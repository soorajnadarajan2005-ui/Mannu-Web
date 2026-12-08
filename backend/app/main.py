import os
import hmac
import hashlib
import secrets
from decimal import Decimal
from datetime import datetime, timedelta
from fastapi import Depends, FastAPI, Header, HTTPException, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session
from jose import JWTError, jwt
from passlib.context import CryptContext
from app.database.session import Base, engine, get_db
from app.models.models import (AdminUser, AuditLog, Banner, Category, Coupon, Customer,
                               InventoryMovement, Order, OrderItem, Payment, Product,
                               ProductVariant, SchoolEnquiry, WebsiteSetting)
from app.schemas.schemas import CheckoutIn, LoginIn, ProductOut, SchoolEnquiryIn, VariantUpdateIn

app = FastAPI(title="Bhoomi Clay API", version="1.0.0")
DEV_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("CORS_ORIGINS", DEV_ORIGINS).split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

DEFAULT_ADMIN_EMAIL = "admin@bhoomiclay.local"
DEFAULT_ADMIN_PASSWORD = "change-me"
DEFAULT_JWT_SECRET = "change-this-local-development-secret"
SECRET = os.getenv("JWT_SECRET", DEFAULT_JWT_SECRET)
ALGORITHM = "HS256"
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def is_production():
    return os.getenv("APP_ENV", os.getenv("ENVIRONMENT", "development")).lower() in {"production", "prod"}

def validate_production_config():
    if not is_production():
        return
    email = os.getenv("ADMIN_EMAIL", "")
    password = os.getenv("ADMIN_PASSWORD", "")
    secret = os.getenv("JWT_SECRET", "")
    if email.strip().lower() in {"", DEFAULT_ADMIN_EMAIL}:
        raise RuntimeError("Production requires a non-default ADMIN_EMAIL.")
    if password in {"", DEFAULT_ADMIN_PASSWORD}:
        raise RuntimeError("Production requires a non-default ADMIN_PASSWORD.")
    if secret in {"", DEFAULT_JWT_SECRET}:
        raise RuntimeError("Production requires a non-default JWT_SECRET.")

@app.on_event("startup")
def startup():
    validate_production_config()
    Base.metadata.create_all(bind=engine)
    db = next(get_db())
    try:
        if is_production():
            existing_admins = db.query(AdminUser).all()
            if any(
                user.email.strip().lower() == DEFAULT_ADMIN_EMAIL
                or pwd_context.verify(DEFAULT_ADMIN_PASSWORD, user.password_hash)
                for user in existing_admins
            ):
                raise RuntimeError("A default admin account exists in the production database. Change its credentials before starting.")
        if not db.query(Category).first():
            category = Category(name="Natural Dry Clay")
            db.add(category); db.flush()
            product = Product(category_id=category.id, name="Bhoomi Clay Natural Dry Clay",
                              description="Pure natural dry clay.")
            db.add(product); db.flush()
            db.add(ProductVariant(product_id=product.id, name="500 g", price=Decimal("249"), stock=42))
            db.add(ProductVariant(product_id=product.id, name="1 kg", price=Decimal("449"), stock=42))
        else:
            natural_category = db.query(Category).filter_by(name="Natural clay").first()
            natural_product = db.query(Product).filter(Product.name.ilike("%Natural%Clay%")).first()
            if not natural_product:
                natural_product = db.query(Product).first()
            if natural_product:
                natural_product.name = "Bhoomi Clay Natural Dry Clay"
                natural_product.description = "Pure natural dry clay from nature."
                natural_product.category_id = natural_category.id if natural_category else natural_product.category_id
                natural_product.is_active = True
                for product in db.query(Product).filter(Product.id != natural_product.id).all():
                    product.is_active = False
                variants = natural_product.variants
                if len(variants) >= 2:
                    variants[0].name = "500 g"
                    variants[1].name = "1 kg"
                elif len(variants) == 1:
                    variants[0].name = "500 g"
                    db.add(ProductVariant(product_id=natural_product.id, name="1 kg",
                                          price=variants[0].price, stock=variants[0].stock))
        if not db.query(AdminUser).first():
            email = os.getenv("ADMIN_EMAIL", DEFAULT_ADMIN_EMAIL)
            password = os.getenv("ADMIN_PASSWORD", DEFAULT_ADMIN_PASSWORD)
            db.add(AdminUser(email=email, password_hash=pwd_context.hash(password), role="admin"))
        db.commit()
    finally:
        db.close()

def create_token(email: str):
    return jwt.encode({"sub": email, "exp": datetime.utcnow() + timedelta(hours=8)}, SECRET, algorithm=ALGORITHM)

def require_admin(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        payload = jwt.decode(authorization.split(" ", 1)[1], SECRET, algorithms=[ALGORITHM])
        email = payload.get("sub")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = db.query(AdminUser).filter_by(email=email, is_active=True).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid account")
    return user

@app.get("/api/health")
def health():
    return {"status": "ok"}

@app.get("/api/products", response_model=list[ProductOut])
def list_products(db: Session = Depends(get_db)):
    return db.query(Product).filter_by(is_active=True).all()

@app.post("/api/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.query(AdminUser).filter_by(email=str(body.email), is_active=True).first()
    if not user or not pwd_context.verify(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"access_token": create_token(user.email), "token_type": "bearer"}

@app.post("/api/enquiries/school")
def create_school_enquiry(body: SchoolEnquiryIn, db: Session = Depends(get_db)):
    enquiry = SchoolEnquiry(**body.model_dump())
    db.add(enquiry); db.commit(); db.refresh(enquiry)
    return {"id": enquiry.id, "status": "received"}

def admin_audit(db: Session, admin: AdminUser | None, action: str, entity_type: str, entity_id: int | None = None, details: str | None = None):
    db.add(AuditLog(admin_email=admin.email if admin else None, action=action, entity_type=entity_type, entity_id=entity_id, details=details))

@app.get("/api/admin/customers")
def admin_customers(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    customers = db.query(Customer).order_by(Customer.created_at.desc()).all()
    result = []
    for customer in customers:
        orders = db.query(Order).filter_by(customer_id=customer.id).all()
        result.append({"id": customer.id, "name": customer.name, "phone": customer.phone, "email": customer.email,
                       "created_at": customer.created_at.isoformat(), "order_count": len(orders),
                       "total_spending": float(sum((o.total for o in orders if o.payment_status == "Paid"), Decimal("0"))),
                       "last_purchase": max([o.created_at for o in orders], default=None)})
    return result

@app.get("/api/admin/orders")
def admin_orders(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    orders = db.query(Order).order_by(Order.created_at.desc()).all()
    variant_ids = {item.variant_id for order in orders for item in order.items}
    variants = db.query(ProductVariant).filter(ProductVariant.id.in_(variant_ids)).all() if variant_ids else []
    variants_by_id = {variant.id: variant for variant in variants}
    result = []
    for order in orders:
        customer = db.query(Customer).filter_by(id=order.customer_id).first()
        result.append({"id": order.id, "order_number": order.order_number,
                       "customer": customer.name if customer else "", "phone": customer.phone if customer else "",
                       "email": customer.email if customer else "", "created_at": order.created_at.isoformat(),
                       "total": float(order.total), "payment_status": order.payment_status,
                       "order_status": order.order_status, "address": order.address, "city": order.city,
                       "state": order.state, "pincode": order.pincode,
                       "items": [
                           {
                               "name": variants_by_id[item.variant_id].product.name if item.variant_id in variants_by_id else "Product",
                               "weight": variants_by_id[item.variant_id].name if item.variant_id in variants_by_id else "",
                               "quantity": item.quantity,
                               "unit_price": float(item.unit_price),
                           }
                           for item in order.items
                       ]})
    return result

@app.patch("/api/admin/orders/{order_id}")
def update_order(order_id: int, payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    order = db.query(Order).filter_by(id=order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if "order_status" in payload:
        order.order_status = str(payload["order_status"])
    if "payment_status" in payload:
        if str(payload["payment_status"]) == "Paid" and order.payment_status != "Paid":
            raise HTTPException(status_code=409, detail="Payment status can only change after verified reconciliation")
        order.payment_status = str(payload["payment_status"])
    admin_audit(db, admin, "update", "order", order.id, str(payload))
    db.commit()
    return {"id": order.id, "order_status": order.order_status, "payment_status": order.payment_status}

@app.get("/api/admin/enquiries")
def admin_enquiries(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    return [{"id": e.id, "school_name": e.school_name, "contact_person": e.contact_person, "phone": e.phone,
             "email": e.email, "location": e.location, "student_count": e.student_count, "message": e.message,
             "status": e.status, "created_at": e.created_at.isoformat()}
            for e in db.query(SchoolEnquiry).order_by(SchoolEnquiry.created_at.desc()).all()]

@app.patch("/api/admin/enquiries/{enquiry_id}")
def update_enquiry(enquiry_id: int, payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    enquiry = db.query(SchoolEnquiry).filter_by(id=enquiry_id).first()
    if not enquiry:
        raise HTTPException(status_code=404, detail="Enquiry not found")
    if "status" in payload:
        enquiry.status = str(payload["status"])
    admin_audit(db, admin, "update", "enquiry", enquiry.id, str(payload))
    db.commit()
    return {"id": enquiry.id, "status": enquiry.status}

@app.post("/api/admin/products")
def create_product(payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    category = db.query(Category).filter_by(id=int(payload.get("category_id", 0))).first()
    if not category:
        category = db.query(Category).first()
    if not category:
        raise HTTPException(status_code=400, detail="Create a category first")
    product = Product(category_id=category.id, name=str(payload["name"]).strip(),
                      description=str(payload.get("description", "")), image_url=payload.get("image_url"),
                      is_active=payload.get("status", "Active") == "Active")
    db.add(product); db.flush()
    variant = ProductVariant(product_id=product.id, name=str(payload.get("weight", "500 g")),
                             price=Decimal(str(payload.get("price", 0))), stock=int(payload.get("stock", 0)))
    db.add(variant)
    admin_audit(db, admin, "create", "product", product.id, str(payload))
    db.commit(); db.refresh(product)
    return {"id": product.id, "name": product.name}

@app.patch("/api/admin/products/{product_id}")
def update_product(product_id: int, payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    product = db.query(Product).filter_by(id=product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    if "name" in payload:
        product.name = str(payload["name"])
    if "description" in payload:
        product.description = str(payload["description"])
    if "image_url" in payload:
        product.image_url = payload["image_url"]
    if "category_id" in payload:
        product.category_id = int(payload["category_id"])
    if "status" in payload:
        product.is_active = str(payload["status"]) == "Active"
    if "price" in payload or "stock" in payload or "weight" in payload:
        variant = product.variants[0] if product.variants else None
        if not variant:
            variant = ProductVariant(product_id=product.id, name="500 g")
            db.add(variant); db.flush()
        if "price" in payload:
            variant.price = Decimal(str(payload["price"]))
        if "stock" in payload:
            previous = variant.stock
            variant.stock = int(payload["stock"])
            db.add(InventoryMovement(variant_id=variant.id, previous_quantity=previous,
                                     new_quantity=variant.stock, reason="Admin product update",
                                     admin_email=admin.email))
        if "weight" in payload:
            variant.name = str(payload["weight"])
    admin_audit(db, admin, "update", "product", product.id, str(payload))
    db.commit()
    return {"id": product.id, "name": product.name, "is_active": product.is_active}

@app.patch("/api/admin/variants/{variant_id}")
def update_variant(variant_id: int, payload: VariantUpdateIn, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    variant = db.query(ProductVariant).filter_by(id=variant_id).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Product size not found")
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No product size changes provided")
    if payload.price is not None:
        variant.price = payload.price
    if payload.stock is not None:
        previous = variant.stock
        variant.stock = payload.stock
        if previous != variant.stock:
            db.add(InventoryMovement(variant_id=variant.id, previous_quantity=previous,
                                     new_quantity=variant.stock, reason="Admin stock update",
                                     admin_email=admin.email))
    admin_audit(db, admin, "update", "product_variant", variant.id, str(updates))
    db.commit()
    return {"id": variant.id, "name": variant.name, "price": float(variant.price), "stock": variant.stock}

@app.delete("/api/admin/products/{product_id}")
def archive_product(product_id: int, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    product = db.query(Product).filter_by(id=product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    product.is_active = False
    admin_audit(db, admin, "archive", "product", product.id)
    db.commit()
    return {"id": product.id, "archived": True}

@app.get("/api/admin/categories")
def admin_categories(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    return [{"id": c.id, "name": c.name} for c in db.query(Category).order_by(Category.id).all()]

@app.post("/api/admin/categories")
def create_category(payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    name = str(payload.get("name", "")).strip()
    if not name:
        raise HTTPException(status_code=400, detail="Category name is required")
    if db.query(Category).filter_by(name=name).first():
        raise HTTPException(status_code=409, detail="Category already exists")
    category = Category(name=name); db.add(category); db.flush()
    admin_audit(db, admin, "create", "category", category.id, name)
    db.commit()
    return {"id": category.id, "name": category.name}

@app.get("/api/admin/settings")
def get_settings(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    return {setting.key: setting.value for setting in db.query(WebsiteSetting).all()}

@app.put("/api/admin/settings")
def save_settings(payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    for key, value in payload.items():
        if not str(key).replace("_", "").replace("-", "").isalnum():
            raise HTTPException(status_code=400, detail="Invalid setting key")
        setting = db.query(WebsiteSetting).filter_by(key=str(key)).first()
        if setting:
            setting.value = str(value)
            setting.published = True
        else:
            db.add(WebsiteSetting(key=str(key), value=str(value), published=True))
    admin_audit(db, admin, "publish", "website_content", details=str(payload))
    db.commit()
    return {"published": True}

@app.get("/api/content")
def public_content(db: Session = Depends(get_db)):
    return {setting.key: setting.value for setting in db.query(WebsiteSetting).filter_by(published=True).all()}

@app.get("/api/admin/banners")
def list_banners(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    return [{"id": b.id, "title": b.title, "text": b.text, "image_url": b.image_url,
             "cta_text": b.cta_text, "cta_link": b.cta_link, "active": b.active}
            for b in db.query(Banner).order_by(Banner.id.desc()).all()]

@app.post("/api/admin/banners")
def create_banner(payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    banner = Banner(title=str(payload.get("title", "")).strip(), text=payload.get("text"),
                    image_url=payload.get("image_url"), cta_text=payload.get("cta_text"),
                    cta_link=payload.get("cta_link"), active=bool(payload.get("active", True)))
    db.add(banner); db.flush()
    admin_audit(db, admin, "create", "banner", banner.id)
    db.commit()
    return {"id": banner.id, "title": banner.title}

@app.get("/api/admin/coupons")
def list_coupons(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    return [{"id": c.id, "code": c.code, "discount_type": c.discount_type,
             "discount_value": float(c.discount_value), "minimum_order": float(c.minimum_order),
             "active": c.active} for c in db.query(Coupon).order_by(Coupon.id.desc()).all()]

@app.post("/api/admin/coupons")
def create_coupon(payload: dict, db: Session = Depends(get_db), admin: AdminUser = Depends(require_admin)):
    code = str(payload.get("code", "")).strip().upper()
    if not code:
        raise HTTPException(status_code=400, detail="Coupon code is required")
    if db.query(Coupon).filter_by(code=code).first():
        raise HTTPException(status_code=409, detail="Coupon already exists")
    coupon = Coupon(code=code, discount_type=str(payload.get("discount_type", "percentage")),
                    discount_value=Decimal(str(payload.get("discount_value", 0))),
                    minimum_order=Decimal(str(payload.get("minimum_order", 0))),
                    usage_limit=payload.get("usage_limit"), active=bool(payload.get("active", True)))
    db.add(coupon); db.flush()
    admin_audit(db, admin, "create", "coupon", coupon.id)
    db.commit()
    return {"id": coupon.id, "code": coupon.code}

@app.get("/api/banners")
def public_banners(db: Session = Depends(get_db)):
    now = datetime.utcnow()
    return [{"title": b.title, "text": b.text, "image_url": b.image_url,
             "cta_text": b.cta_text, "cta_link": b.cta_link}
            for b in db.query(Banner).filter_by(active=True).all()
            if (b.starts_at is None or b.starts_at <= now) and (b.ends_at is None or b.ends_at >= now)]

@app.post("/api/admin/upload")
async def upload_image(file: UploadFile = File(...), _: AdminUser = Depends(require_admin)):
    allowed = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed:
        raise HTTPException(status_code=415, detail="Only JPEG, PNG and WebP images are allowed")
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image exceeds 5 MB")
    upload_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
    os.makedirs(upload_dir, exist_ok=True)
    extension = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}[file.content_type]
    filename = f"{secrets.token_hex(12)}{extension}"
    with open(os.path.join(upload_dir, filename), "wb") as destination:
        destination.write(data)
    return {"url": f"/uploads/{filename}"}

@app.post("/api/checkout")
def create_order(body: CheckoutIn, db: Session = Depends(get_db)):
    subtotal = Decimal("0")
    resolved = []
    for item in body.items:
        variant = db.query(ProductVariant).filter_by(id=item.variant_id).first()
        if not variant:
            raise HTTPException(status_code=404, detail=f"Variant {item.variant_id} not found")
        if variant.stock < item.quantity:
            raise HTTPException(status_code=409, detail=f"Insufficient stock for {variant.name}")
        subtotal += Decimal(str(variant.price)) * item.quantity
        resolved.append((variant, item.quantity))
    delivery = Decimal("99") if subtotal < 999 else Decimal("0")
    discount = Decimal("0")
    if body.coupon_code:
        coupon = db.query(Coupon).filter_by(code=body.coupon_code.strip().upper(), active=True).first()
        if coupon:
            if subtotal >= coupon.minimum_order:
                if coupon.discount_type == "fixed":
                    discount = min(coupon.discount_value, subtotal)
                else:
                    discount = subtotal * coupon.discount_value / Decimal("100")
                    if coupon.maximum_discount is not None:
                        discount = min(discount, coupon.maximum_discount)
    total = subtotal + delivery - discount
    customer = Customer(name=body.name, phone=body.phone, email=body.email)
    db.add(customer); db.flush()
    order = Order(order_number=f"BC-{datetime.utcnow():%Y%m%d}-{secrets.token_hex(3).upper()}", customer_id=customer.id,
                  subtotal=subtotal, delivery_charge=delivery, total=total, address=body.address, city=body.city,
                  state=body.state, pincode=body.pincode)
    db.add(order); db.flush()
    for variant, quantity in resolved:
        db.add(OrderItem(order_id=order.id, variant_id=variant.id, quantity=quantity, unit_price=variant.price))
        variant.stock -= quantity
    db.commit(); db.refresh(order)

    razorpay_order_id = None
    key_id = os.getenv("RAZORPAY_KEY_ID")
    key_secret = os.getenv("RAZORPAY_KEY_SECRET")
    if key_id and key_secret:
        try:
            import razorpay
            client = razorpay.Client(auth=(key_id, key_secret))
            payment_order = client.order.create({"amount": int(total * 100), "currency": "INR", "receipt": order.order_number})
            razorpay_order_id = payment_order["id"]
            order.razorpay_order_id = razorpay_order_id
            db.commit()
        except Exception as exc:
            db.rollback()
            raise HTTPException(status_code=502, detail=f"Unable to create Razorpay order: {exc}") from exc
    return {"order_number": order.order_number, "total": str(total), "razorpay_order_id": razorpay_order_id,
            "key_id": key_id if key_id else None, "configured": bool(key_id and key_secret)}

@app.post("/api/payments/verify")
def verify_payment(payload: dict, db: Session = Depends(get_db)):
    required = ("razorpay_order_id", "razorpay_payment_id", "razorpay_signature")
    if any(not payload.get(name) for name in required):
        raise HTTPException(status_code=400, detail="Missing payment fields")
    secret = os.getenv("RAZORPAY_KEY_SECRET")
    if not secret:
        raise HTTPException(status_code=503, detail="Razorpay secret is not configured")
    order = db.query(Order).filter_by(razorpay_order_id=payload["razorpay_order_id"]).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    expected = hmac.new(secret.encode(), f"{payload['razorpay_order_id']}|{payload['razorpay_payment_id']}".encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, payload["razorpay_signature"]):
        raise HTTPException(status_code=400, detail="Invalid payment signature")
    if order.payment_status == "Paid":
        return {"order_number": order.order_number, "payment_status": "Paid"}
    payment = Payment(order_id=order.id, razorpay_payment_id=payload["razorpay_payment_id"],
                      razorpay_signature=payload["razorpay_signature"], amount=order.total, status="Paid")
    db.add(payment)
    order.payment_status = "Paid"; order.order_status = "Processing"
    db.commit()
    return {"order_number": order.order_number, "payment_status": "Paid"}

@app.post("/api/payments/webhook")
async def razorpay_webhook(request: Request, x_razorpay_signature: str = Header(default=""), db: Session = Depends(get_db)):
    secret = os.getenv("RAZORPAY_WEBHOOK_SECRET")
    body = await request.body()
    if not secret or not hmac.compare_digest(hmac.new(secret.encode(), body, hashlib.sha256).hexdigest(), x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    event = await request.json()
    if event.get("event") == "payment.captured":
        entity = event.get("payload", {}).get("payment", {}).get("entity", {})
        razorpay_order_id = entity.get("order_id")
        payment_id = entity.get("id")
        order = db.query(Order).filter_by(razorpay_order_id=razorpay_order_id).first()
        if order and order.payment_status != "Paid":
            db.add(Payment(order_id=order.id, razorpay_payment_id=payment_id, amount=order.total, status="Paid"))
            order.payment_status = "Paid"; order.order_status = "Processing"; db.commit()
    return {"received": True}

@app.get("/api/admin/dashboard")
def dashboard(db: Session = Depends(get_db), _: AdminUser = Depends(require_admin)):
    orders = db.query(Order).all()
    customers = db.query(Customer).all()
    enquiries = db.query(SchoolEnquiry).all()
    active_products = db.query(Product).filter_by(is_active=True).all()
    low_stock = (db.query(ProductVariant)
                 .join(Product)
                 .filter(Product.is_active.is_(True), ProductVariant.stock < 20)
                 .all())
    local_now = datetime.utcnow() + timedelta(hours=5, minutes=30)
    today_start = local_now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(hours=5, minutes=30)
    tomorrow_start = today_start + timedelta(days=1)
    today_sales = sum(
        (order.total for order in orders
         if order.payment_status == "Paid" and today_start <= order.created_at < tomorrow_start),
        Decimal("0"),
    )
    return {"total_orders": len(orders), "total_revenue": float(sum((o.total for o in orders if o.payment_status == "Paid"), Decimal("0"))),
            "today_sales": float(today_sales),
            "total_customers": len(customers), "completed_orders": len([o for o in orders if o.order_status == "Delivered"]),
            "pending_orders": len([o for o in orders if o.order_status == "Pending"]),
            "new_enquiries": len([e for e in enquiries if e.status == "New"]),
            "total_products": len(active_products),
            "low_stock_products": len(low_stock),
            "low_stock_items": [{"id": v.id, "name": v.product.name, "weight": v.name, "stock": v.stock} for v in low_stock[:10]],
            "recent_orders": [{"order_number": o.order_number, "status": o.order_status, "payment_status": o.payment_status, "total": float(o.total)} for o in sorted(orders, key=lambda x: x.created_at, reverse=True)[:10]]}
