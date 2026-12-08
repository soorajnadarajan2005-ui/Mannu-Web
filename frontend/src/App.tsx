import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { MessageCircle, Phone, ShoppingCart } from 'lucide-react'
import './App.css'

const LivingSoilExperience = lazy(() => import('./sections/LivingSoilExperience'))

type Product = {
  id: number
  variantId: number
  name: string
  description: string
  category: string
  price: number
  weight: string
  stock: number
  tone: string
  image?: string
}

type CartItem = Product & { quantity: number }

const apiUrl = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8001'
const formatPrice = (value: number) => `₹${value.toLocaleString('en-IN')}`

function Brand({ light = false }: { light?: boolean }) {
  return (
    <span className={`brand ${light ? 'brand-light' : ''}`}>
      <span className="brand-leaves" aria-hidden="true"><i /><i /></span>
      <span className="brand-name" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, whiteSpace: 'nowrap' }}>
        <strong lang="ml" style={{ fontFamily: "'Manjari', 'Nirmala UI', sans-serif", fontSize: 36, lineHeight: 1.15 }}>മണ്ണ്</strong>{' '}
        <b style={{ fontSize: 12, lineHeight: 1.2, letterSpacing: '0.18em', alignSelf: 'center', margin: 0 }}>Bhoomi Clay</b>
      </span>
    </span>
  )
}

export default function App() {
  const livingScrollRef = useRef<HTMLElement | null>(null)
  const [cart, setCart] = useState<CartItem[]>(() => {
    try { return JSON.parse(localStorage.getItem('bhoomi-cart') || '[]') } catch { return [] }
  })
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [content, setContent] = useState<Record<string, string>>({})
  const [toast, setToast] = useState('')

  useEffect(() => localStorage.setItem('bhoomi-cart', JSON.stringify(cart)), [cart])
  useEffect(() => {
    Promise.all([
      fetch(`${apiUrl}/api/products`).then((response) => response.ok ? response.json() : []).catch(() => []),
      fetch(`${apiUrl}/api/content`).then((response) => response.ok ? response.json() : {}).catch(() => ({})),
    ]).then(([items, settings]) => {
      if (Array.isArray(items)) {
        setProducts(items.slice(0, 1).flatMap((item: any, itemIndex: number) =>
          item.variants.slice(0, 2).map((variant: any, variantIndex: number) => ({
            id: item.id * 10 + variantIndex,
            variantId: variant.id,
            name: item.name,
            description: item.description,
            category: 'Natural Dry Clay',
            price: Number(variant.price),
            weight: variant.name,
            stock: Number(variant.stock),
            tone: itemIndex % 2 === 0 ? 'kraft' : 'kraft-dark',
            image: variant.name === '500 g' ? '/bhoomi-500g.jpg' : variant.name === '1 kg' ? '/bhoomi-1kg.jpg' : undefined,
          }))
        ))
      }
      setContent(settings)
    })
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + item.price * item.quantity, 0), [cart])
  const delivery = subtotal > 0 && subtotal < 999 ? 99 : 0
  const quantityInCart = cart.reduce((sum, item) => sum + item.quantity, 0)

  const addToCart = (product: Product) => {
    if (product.stock < 1) {
      setToast('This pack is currently out of stock')
      return
    }
    setCart((current) => {
      const existing = current.find((item) => item.variantId === product.variantId)
      if (existing) {
        return current.map((item) => item.variantId === product.variantId
          ? { ...item, quantity: Math.min(item.quantity + 1, item.stock) }
          : item)
      }
      return [...current, { ...product, quantity: 1 }]
    })
    setToast('Mannukkuttan says: added to your basket!')
  }

  const updateQuantity = (variantId: number, quantity: number) => {
    setCart((current) => current.map((item) => item.variantId === variantId
      ? { ...item, quantity: Math.max(1, Math.min(quantity, item.stock)) }
      : item))
  }

  const submitSchoolEnquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    try {
      const response = await fetch(`${apiUrl}/api/enquiries/school`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          school_name: data.get('school'),
          contact_person: data.get('contact'),
          phone: data.get('phone'),
          email: data.get('email'),
          location: data.get('location'),
          student_count: Number(data.get('students')),
          message: data.get('message'),
        }),
      })
      if (!response.ok) throw new Error('Unable to submit enquiry')
      form.reset()
      setToast('Thank you. Your school enquiry has been recorded.')
    } catch {
      setToast('The server is unavailable. Please try again.')
    }
  }

  const submitCheckout = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    if (cart.some((item) => !item.variantId)) {
      setToast('Please add the products again from the shop')
      return
    }
    try {
      const response = await fetch(`${apiUrl}/api/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.get('name'),
          phone: data.get('phone'),
          email: data.get('email'),
          address: data.get('address'),
          city: data.get('city'),
          state: data.get('state'),
          pincode: data.get('pincode'),
          items: cart.map((item) => ({ variant_id: item.variantId, quantity: item.quantity })),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Unable to create order')
      setToast(result.configured
        ? `Order ${result.order_number} created. Complete payment in Razorpay.`
        : `Order ${result.order_number} created. Razorpay credentials are not configured.`)
      setCheckoutOpen(false)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Checkout failed')
    }
  }

  const whatsappNumber = (content.whatsapp_number || '910000000000').replace(/\D/g, '')
  const contactPhone = (content.contact_phone || '').replace(/[^\d+]/g, '')

  return (
    <div className="site-shell" style={{
      '--brand-primary': content.primary_color || '#1f5418',
      '--brand-secondary': content.secondary_color || '#6b2a14',
    } as CSSProperties}>
      <header className="nav">
        <a href="#home" aria-label="Bhoomi Clay home"><Brand /></a>
        <button className="menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation" aria-expanded={menuOpen}>
          <span /><span /><span />
        </button>
        <nav className={menuOpen ? 'nav-links open' : 'nav-links'} aria-label="Main navigation">
          <a href="#benefits" onClick={() => setMenuOpen(false)}>Our Story</a>
          <a href="#products" onClick={() => setMenuOpen(false)}>Shop</a>
          <a href="#schools" onClick={() => setMenuOpen(false)}>For Schools</a>
          <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>
        </nav>
        <button className="cart-button" onClick={() => setCartOpen(true)} aria-label={`Open basket with ${quantityInCart} items`}>
          <ShoppingCart aria-hidden="true" />
          <span className="cart-count">{quantityInCart}</span>
        </button>
      </header>

      <main>
        <Suspense fallback={
          <section className="living-loading" aria-label="The Living Soil experience">
            <img src="/bhoomi-pack.jpg" alt="Bhoomi Clay Natural Dry Clay packs" />
            <a className="button primary" href="#products">Shop now <span>→</span></a>
          </section>
        }>
          <LivingSoilExperience containerRef={livingScrollRef} content={content} />
        </Suspense>

        <section className="difference section" id="benefits">
          <div className="section-heading">
            <p className="eyebrow">Why natural clay</p>
            <h2>Earth makes <em>room for wonder.</em></h2>
          </div>
          <div className="comparison">
            <article><span>01</span><h3>Natural dry clay</h3><p>A tactile earth-derived material for crafts, pottery and hands-on exploration.</p></article>
            <article><span>02</span><h3>Synthetic modelling materials</h3><p>Manufactured alternatives designed primarily for consistent modelling and repeated reshaping.</p></article>
          </div>
          <div className="learning-grid">
            {[
              ['Sensory exploration', 'Notice texture, weight and form.'],
              ['Creative expression', 'Turn ideas into physical creations.'],
              ['Fine motor practice', 'Pinch, press, roll and shape.'],
              ['Shape & form', 'Explore balance and structure.'],
              ['Environmental learning', 'Build hands-on earth awareness.'],
              ['Creative problem-solving', 'Experiment, adapt and try again.'],
            ].map(([title, text], index) => (
              <article key={title}><span>0{index + 1}</span><h3>{title}</h3><p>{text}</p></article>
            ))}
          </div>
        </section>

        <section className="products section" id="products">
          <div className="section-heading product-heading">
            <div><p className="eyebrow">The collection</p><h2>Choose your <em>pack.</em></h2></div>
          </div>
          {products.length === 0 ? (
            <div className="product-loading">Loading available packs…</div>
          ) : (
            <div className="product-grid">
              {products.map((product) => (
                <article className="product-card" key={product.variantId}>
                  <div className="product-visual">
                    {product.image ? (
                      <img className="product-photo" src={product.image} alt={`${product.name} ${product.weight} pack`} />
                    ) : (
                      <div className="mini-pack">
                        <span className="mini-malayalam">മണ്ണ്</span>
                        <strong>Bhoomi<br />Clay</strong>
                        <small>Natural Dry Clay</small>
                        <b>{product.weight}</b>
                      </div>
                    )}
                    {product.stock < 20 && <span className="stock-badge">Low stock</span>}
                  </div>
                  <div className="product-info">
                    <p>Natural dry clay</p>
                    <h3>Bhoomi Clay Natural Dry Clay</h3>
                    <span>{product.weight}</span>
                    <div className="product-footer">
                      <strong>{formatPrice(product.price)}</strong>
                      <button disabled={product.stock < 1} onClick={() => addToCart(product)}>
                        {product.stock < 1 ? 'Sold out' : 'Add to bag'} <b>+</b>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="schools section" id="schools">
          <div className="school-copy">
            <p className="eyebrow">Bhoomi for schools</p>
            <h2>Bring nature into<br /><em>the classroom.</em></h2>
            <p>Plan clay workshops, creative activities and educational programmes for your students.</p>
            <ul><li>School awareness campaigns</li><li>Hands-on clay workshops</li><li>Creative learning programmes</li><li>Bulk institutional supply</li></ul>
          </div>
          <form className="enquiry-form" onSubmit={submitSchoolEnquiry}>
            <h3>Start a partnership</h3>
            <div className="form-grid">
              <label>School name<input required name="school" placeholder="Institution name" /></label>
              <label>Contact person<input required name="contact" placeholder="Full name" /></label>
              <label>Phone number<input required name="phone" placeholder="+91" /></label>
              <label>Email<input required type="email" name="email" placeholder="name@school.edu" /></label>
              <label>Location<input required name="location" placeholder="City / district" /></label>
              <label>Number of students<input required type="number" min={1} name="students" placeholder="e.g. 100" /></label>
              <label className="full">Message<textarea name="message" rows={4} placeholder="Tell us about your programme" /></label>
            </div>
            <button className="button primary" type="submit">Send enquiry <span>→</span></button>
          </form>
        </section>

        <section className="contact section" id="contact">
          <div><p className="eyebrow">Stay in touch</p><h2>Let’s create<br /><em>something natural.</em></h2></div>
          <div className="contact-actions">
            {contactPhone && <a className="button ghost" href={`tel:${contactPhone}`}>Call us</a>}
            <a className="button primary" href={`https://wa.me/${whatsappNumber}?text=Hello%20Bhoomi%20Clay`} target="_blank" rel="noreferrer">WhatsApp enquiry <span>→</span></a>
            <a className="button ghost" href="#schools">Bulk order enquiry</a>
          </div>
        </section>
      </main>

      <footer>
        <Brand light />
        <p>{content.footer_description || 'Original natural clay for creative learning.'}</p>
        <div className="footer-meta"><p>© 2026 Bhoomi Clay</p><a href="/admin/login">Admin login</a></div>
      </footer>

      <a className="whatsapp" href={`https://wa.me/${whatsappNumber}?text=Hello%20Bhoomi%20Clay`} target="_blank" rel="noreferrer" aria-label="Contact on WhatsApp">
        <MessageCircle className="whatsapp-bubble" aria-hidden="true" />
        <Phone className="whatsapp-phone" aria-hidden="true" />
      </a>

      {cartOpen && (
        <div className="cart-overlay" onMouseDown={() => setCartOpen(false)}>
          <aside className="cart-drawer" onMouseDown={(event) => event.stopPropagation()} aria-label="Shopping basket">
            <div className="cart-header"><h2>Your basket <span>{quantityInCart}</span></h2><button onClick={() => setCartOpen(false)} aria-label="Close basket">×</button></div>
            {cart.length === 0 ? (
              <div className="empty-cart"><span>മണ്ണ്</span><h3>Your basket is empty</h3><p>Explore natural clay made for creativity.</p><button className="button primary" onClick={() => setCartOpen(false)}>Continue shopping</button></div>
            ) : (
              <>
                <div className="cart-items">
                  {cart.map((item) => (
                    <article key={item.variantId}>
                      <div className="cart-thumb">{item.image ? <img src={item.image} alt="" /> : <span>മണ്ണ്</span>}</div>
                      <div className="cart-item-info"><p>{item.name}</p><small>{item.weight}</small><div className="quantity"><button onClick={() => updateQuantity(item.variantId, item.quantity - 1)}>−</button><span>{item.quantity}</span><button onClick={() => updateQuantity(item.variantId, item.quantity + 1)}>+</button></div></div>
                      <div className="cart-item-price"><strong>{formatPrice(item.price * item.quantity)}</strong><button onClick={() => setCart((current) => current.filter((entry) => entry.variantId !== item.variantId))}>Remove</button></div>
                    </article>
                  ))}
                </div>
                <div className="cart-summary"><p><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></p><p><span>Delivery</span><strong>{delivery ? formatPrice(delivery) : 'Free'}</strong></p><p className="total"><span>Total</span><strong>{formatPrice(subtotal + delivery)}</strong></p><button className="button primary" onClick={() => { setCartOpen(false); setCheckoutOpen(true) }}>Proceed to checkout <span>→</span></button></div>
              </>
            )}
          </aside>
        </div>
      )}

      {checkoutOpen && (
        <div className="cart-overlay" onMouseDown={() => setCheckoutOpen(false)}>
          <aside className="checkout-drawer" onMouseDown={(event) => event.stopPropagation()} aria-label="Checkout">
            <div className="cart-header"><h2>Checkout</h2><button onClick={() => setCheckoutOpen(false)} aria-label="Close checkout">×</button></div>
            <form className="checkout-form" onSubmit={submitCheckout}>
              <label>Customer name<input required name="name" autoComplete="name" /></label>
              <label>Phone number<input required name="phone" autoComplete="tel" /></label>
              <label>Email<input required type="email" name="email" autoComplete="email" /></label>
              <label>Full delivery address<textarea required name="address" rows={3} autoComplete="street-address" /></label>
              <div className="checkout-grid"><label>City<input required name="city" /></label><label>State<input required name="state" /></label></div>
              <label>Pincode<input required name="pincode" pattern="[0-9]{6}" inputMode="numeric" /></label>
              <div className="checkout-total"><span>Amount due</span><strong>{formatPrice(subtotal + delivery)}</strong></div>
              <button className="button primary" type="submit">Place order <span>→</span></button>
            </form>
          </aside>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}
