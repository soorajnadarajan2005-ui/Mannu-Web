from decimal import Decimal
from pydantic import BaseModel, Field

class VariantOut(BaseModel):
    id: int
    name: str
    price: Decimal
    stock: int
    model_config = {"from_attributes": True}

class ProductOut(BaseModel):
    id: int
    name: str
    description: str
    image_url: str | None
    variants: list[VariantOut]
    model_config = {"from_attributes": True}

class VariantUpdateIn(BaseModel):
    price: Decimal | None = Field(default=None, ge=0)
    stock: int | None = Field(default=None, ge=0)

class CartItemIn(BaseModel):
    variant_id: int
    quantity: int = Field(gt=0, le=20)

class CheckoutIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    phone: str = Field(min_length=7, max_length=20)
    email: str
    address: str = Field(min_length=5)
    city: str = Field(min_length=2)
    state: str = Field(min_length=2)
    pincode: str = Field(pattern=r"^\d{6}$")
    items: list[CartItemIn] = Field(min_length=1)
    coupon_code: str | None = None

class SchoolEnquiryIn(BaseModel):
    school_name: str = Field(min_length=2)
    contact_person: str = Field(min_length=2)
    phone: str = Field(min_length=7)
    email: str = Field(min_length=3)
    location: str = Field(min_length=2)
    student_count: int = Field(gt=0)
    message: str | None = None

class LoginIn(BaseModel):
    email: str
    password: str
