import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ChevronRight,
  ClipboardList,
  Home,
  LogOut,
  MessageCircle,
  Minus,
  MoreHorizontal,
  Package,
  Phone,
  Plus,
  Search,
  Store,
  X,
} from 'lucide-react'
import './Admin.css'

const API = import.meta.env.VITE_API_URL || 'http://localhost:8001'

type Screen = 'Home' | 'Orders' | 'Products' | 'Enquiries' | 'Website'
type OrderFilter = { status?: string; payment?: string; today?: boolean; lowStock?: boolean }
type AdminProduct = {
  id: number
  name: string
  description: string
  image_url: string | null
  variants: Array<{ id: number; name: string; price: string; stock: number }>
}
type AdminOrder = {
  id: number
  order_number: string
  customer: string
  phone: string
  email: string
  created_at: string
  total: number
  payment_status: string
  order_status: string
  address: string
  city: string
  state: string
  pincode: string
  items: Array<{ name: string; weight: string; quantity: number; unit_price: number }>
}
type Enquiry = {
  id: number
  school_name: string
  contact_person: string
  phone: string
  email: string
  location: string
  student_count: number
  message: string | null
  status: string
  created_at: string
}
type DashboardData = {
  today_sales: number
  pending_orders: number
  low_stock_products: number
  new_enquiries: number
  recent_orders: Array<{ order_number: string; status: string; payment_status: string; total: number }>
  low_stock_items: Array<{ id: number; name: string; weight: string; stock: number }>
}
type DraftVariant = { price: string; stock: number }

const primaryNavigation = [
  { label: 'Home' as const, icon: Home },
  { label: 'Orders' as const, icon: ClipboardList },
  { label: 'Products' as const, icon: Package },
]
const orderStatuses = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled']
const nextOrderStatus: Record<string, string> = {
  Pending: 'Confirmed',
  Confirmed: 'Processing',
  Processing: 'Shipped',
  Shipped: 'Delivered',
}

async function adminRequest<T>(
  path: string,
  token: string,
  onUnauthorized: () => void,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${API}${path}`, { ...init, headers })
  const data = await response.json().catch(() => ({}))
  if (response.status === 401) {
    onUnauthorized()
    throw new Error('Your session expired. Sign in again to continue.')
  }
  if (!response.ok) {
    const detail = typeof data === 'object' && data !== null && 'detail' in data ? String(data.detail) : 'Request failed. Please try again.'
    throw new Error(detail)
  }
  return data as T
}

function formatPrice(value: number) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`
}

function isTodayInIndia(value: string) {
  const utcValue = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`
  const orderDate = new Date(utcValue)
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  return orderDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === today
}

export default function AdminApp() {
  const [token, setToken] = useState(() => localStorage.getItem('bhoomi-admin-token') || '')
  const [sessionExpired, setSessionExpired] = useState(false)
  const [screen, setScreen] = useState<Screen>('Home')
  const [orderFilter, setOrderFilter] = useState<OrderFilter>({})
  const [moreOpen, setMoreOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  const handleUnauthorized = useCallback(() => {
    localStorage.removeItem('bhoomi-admin-token')
    setToken('')
    setSessionExpired(true)
    navigate('/admin/login', { replace: true })
  }, [navigate])

  const logout = () => {
    localStorage.removeItem('bhoomi-admin-token')
    setToken('')
    setSessionExpired(false)
    navigate('/admin/login', { replace: true })
  }

  const selectScreen = (next: Screen, filters: OrderFilter = {}) => {
    setScreen(next)
    setOrderFilter(filters)
    setMoreOpen(false)
  }

  useEffect(() => {
    if (!token && location.pathname !== '/admin/login') {
      navigate('/admin/login', { replace: true })
    } else if (token && (location.pathname === '/admin' || location.pathname === '/admin/login')) {
      navigate('/admin/dashboard', { replace: true })
    }
  }, [token, location.pathname, navigate])

  if (!token) {
    if (location.pathname !== '/admin/login') return null
    return (
      <Login
        notice={sessionExpired ? 'Your session expired. Sign in again to continue.' : ''}
        onLogin={(value) => {
          localStorage.setItem('bhoomi-admin-token', value)
          setSessionExpired(false)
          setToken(value)
          navigate('/admin/dashboard', { replace: true })
        }}
      />
    )
  }

  const currentTitle = screen === 'Website' ? 'Website text & contacts' : screen
  const content = screen === 'Home'
    ? <HomeScreen
        token={token}
        onUnauthorized={handleUnauthorized}
        onOrders={(filters) => selectScreen('Orders', filters)}
        onProducts={() => selectScreen('Products')}
        onLowStockProducts={() => selectScreen('Products', { lowStock: true })}
        onEnquiries={() => selectScreen('Enquiries', { status: 'New' })}
      />
    : screen === 'Orders'
      ? <OrdersScreen token={token} onUnauthorized={handleUnauthorized} initialFilter={orderFilter} />
      : screen === 'Products'
        ? <ProductsScreen token={token} onUnauthorized={handleUnauthorized} lowStockOnly={Boolean(orderFilter.lowStock)} />
        : screen === 'Enquiries'
          ? <EnquiriesScreen token={token} onUnauthorized={handleUnauthorized} initialStatus={orderFilter.status} />
          : <WebsiteScreen token={token} onUnauthorized={handleUnauthorized} />

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <button className="admin-brand" onClick={() => selectScreen('Home')} aria-label="Go to admin home">
          <span className="admin-brand-mark">മ</span>
          <span className="admin-brand-copy"><strong>മണ്ണ്</strong><small>Bhoomi Clay</small></span>
        </button>
        <nav className="admin-primary-nav" aria-label="Admin navigation">
          {primaryNavigation.map(({ label, icon: Icon }) => (
            <button key={label} className={screen === label ? 'active' : ''} onClick={() => selectScreen(label)}>
              <Icon size={21} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
          <button className={moreOpen ? 'active' : ''} onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen}>
            <MoreHorizontal size={21} aria-hidden="true" /><span>More</span>
          </button>
        </nav>
        <p className="sidebar-note">Shop owner dashboard</p>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-page-heading">
            <span>മണ്ണ് · Bhoomi Clay</span>
            <h1>{currentTitle}</h1>
          </div>
          <div className="admin-topbar-status"><span className="status-dot" />Shop dashboard</div>
        </header>
        {content}
      </main>

      {moreOpen && (
        <div className="more-backdrop" onClick={() => setMoreOpen(false)}>
          <section className="more-sheet" aria-label="More admin options" onClick={(event) => event.stopPropagation()}>
            <div className="more-sheet-heading"><h2>More</h2><button className="icon-button" onClick={() => setMoreOpen(false)} aria-label="Close more menu"><X /></button></div>
            <button className="more-option" onClick={() => selectScreen('Enquiries')}><MessageCircle /><span>Enquiries</span><ChevronRight /></button>
            <button className="more-option" onClick={() => selectScreen('Website')}><Store /><span>Website text & contacts</span><ChevronRight /></button>
            <button className="more-option more-logout" onClick={logout}><LogOut /><span>Log out</span><ChevronRight /></button>
          </section>
        </div>
      )}

      <nav className="admin-bottom-nav" aria-label="Mobile admin navigation">
        {primaryNavigation.map(({ label, icon: Icon }) => (
          <button key={label} className={screen === label ? 'active' : ''} onClick={() => selectScreen(label)}>
            <Icon size={21} aria-hidden="true" /><span>{label}</span>
          </button>
        ))}
        <button className={moreOpen || screen === 'Enquiries' || screen === 'Website' ? 'active' : ''} onClick={() => setMoreOpen(true)}>
          <MoreHorizontal size={21} aria-hidden="true" /><span>More</span>
        </button>
      </nav>
    </div>
  )
}

function Login({ onLogin, notice }: { onLogin: (token: string) => void; notice: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const response = await fetch(`${API}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.detail || 'Unable to sign in. Check your email and password.')
      onLogin(data.access_token)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to sign in. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="admin-login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand"><span className="admin-brand-mark">മ</span><span><strong>മണ്ണ്</strong><small>Bhoomi Clay</small></span></div>
        <p className="eyebrow">SHOP OWNER ACCESS</p>
        <h1>Welcome back</h1>
        <p className="login-description">Sign in to manage orders, stock and school enquiries.</p>
        {notice && <div className="notice notice-info" role="status">{notice}</div>}
        {error && <div className="notice notice-error" role="alert">{error}</div>}
        <label>Email address<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <button className="button-primary login-submit" disabled={saving}>{saving ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  )
}

function ScreenHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <div className="screen-heading"><div><h2>{title}</h2><p>{description}</p></div>{children}</div>
}

function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return <div className="state-card" role="status"><span className="loading-dot" />{label}</div>
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="state-card empty-state"><Package size={25} aria-hidden="true" /><p>{children}</p></div>
}

function ErrorState({ error, onRetry }: { error: string; onRetry: () => void }) {
  return <div className="state-card error-state" role="alert"><AlertCircle size={23} /><p>{error}</p><button className="button-secondary" onClick={onRetry}>Try again</button></div>
}

function SavedMessage({ children = 'Saved' }: { children?: ReactNode }) {
  return <span className="saved-message" role="status"><Check size={17} />{children}</span>
}

function HomeScreen({
  token,
  onUnauthorized,
  onOrders,
  onProducts,
  onLowStockProducts,
  onEnquiries,
}: {
  token: string
  onUnauthorized: () => void
  onOrders: (filters: OrderFilter) => void
  onProducts: () => void
  onLowStockProducts: () => void
  onEnquiries: () => void
}) {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setData(await adminRequest<DashboardData>('/api/admin/dashboard', token, onUnauthorized))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load the dashboard.')
    } finally {
      setLoading(false)
    }
  }, [token, onUnauthorized])
  useEffect(() => { void load() }, [load])

  if (loading) return <div className="admin-content"><LoadingState label="Loading today’s shop summary…" /></div>
  if (error) return <div className="admin-content"><ErrorState error={error} onRetry={() => void load()} /></div>
  if (!data) return <div className="admin-content"><EmptyState>There’s no dashboard data yet.</EmptyState></div>

  const cards = [
    { title: "Today's sales", value: formatPrice(data.today_sales), note: 'Paid orders today', icon: ArrowUpRight, onClick: () => onOrders({ today: true, payment: 'Paid' }) },
    { title: 'Pending orders', value: String(data.pending_orders), note: 'Need your attention', icon: ClipboardList, onClick: () => onOrders({ status: 'Pending' }) },
    { title: 'Low stock', value: String(data.low_stock_products), note: 'Sizes with fewer than 20 left', icon: Package, onClick: onLowStockProducts },
    { title: 'New enquiries', value: String(data.new_enquiries), note: 'Waiting for a reply', icon: MessageCircle, onClick: onEnquiries },
  ]

  return (
    <div className="admin-content">
      <ScreenHeader title="Good day" description="Here’s what needs your attention today." />
      <div className="dashboard-metrics">
        {cards.map(({ title, value, note, icon: Icon, onClick }) => (
          <button key={title} className="metric-card" onClick={onClick}>
            <span className="metric-icon"><Icon size={21} /></span>
            <span className="metric-title">{title}</span>
            <strong>{value}</strong>
            <span className="metric-note">{note}<ChevronRight size={17} /></span>
          </button>
        ))}
      </div>
      <div className="dashboard-lists">
        <section className="content-card">
          <div className="card-heading"><div><h3>Recent orders</h3><p>Latest activity from your shop</p></div><button className="text-button" onClick={() => onOrders({})}>View all <ChevronRight size={17} /></button></div>
          {data.recent_orders.length ? (
            <div className="compact-list">{data.recent_orders.slice(0, 5).map((order) => (
              <button className="compact-row" key={order.order_number} onClick={() => onOrders({})}>
                <span><strong>{order.order_number}</strong><small>{order.status} · {order.payment_status}</small></span><b>{formatPrice(order.total)}</b>
              </button>
            ))}</div>
          ) : <EmptyState>No orders yet.</EmptyState>}
        </section>
        <section className="content-card">
          <div className="card-heading"><div><h3>Stock watch</h3><p>Sizes that may need a restock</p></div><button className="text-button" onClick={onProducts}>View products <ChevronRight size={17} /></button></div>
          {data.low_stock_items.length ? (
            <div className="compact-list">{data.low_stock_items.slice(0, 5).map((item) => (
              <button className="compact-row" key={item.id} onClick={onLowStockProducts}>
                <span><strong>{item.name}</strong><small>{item.weight}</small></span><b className="stock-low">{item.stock} left</b>
              </button>
            ))}</div>
          ) : <EmptyState>Stock levels look healthy.</EmptyState>}
        </section>
      </div>
    </div>
  )
}

function OrdersScreen({ token, onUnauthorized, initialFilter }: { token: string; onUnauthorized: () => void; initialFilter: OrderFilter }) {
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState(initialFilter.status || 'All statuses')
  const [paymentFilter, setPaymentFilter] = useState(initialFilter.payment || 'All payments')
  const [todayOnly, setTodayOnly] = useState(Boolean(initialFilter.today))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setOrders(await adminRequest<AdminOrder[]>('/api/admin/orders', token, onUnauthorized))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load orders.')
    } finally {
      setLoading(false)
    }
  }, [token, onUnauthorized])
  useEffect(() => { void load() }, [load])

  const filteredOrders = useMemo(() => orders.filter((order) => {
    const needle = search.toLowerCase().trim()
    const matchesSearch = !needle || [order.order_number, order.customer, order.phone, ...order.items.map((item) => `${item.name} ${item.weight}`)]
      .some((value) => value.toLowerCase().includes(needle))
    return matchesSearch
      && (statusFilter === 'All statuses' || order.order_status === statusFilter)
      && (paymentFilter === 'All payments' || order.payment_status === paymentFilter)
      && (!todayOnly || isTodayInIndia(order.created_at))
  }), [orders, search, statusFilter, paymentFilter, todayOnly])

  const changeStatus = async (order: AdminOrder, status: string) => {
    if (status === 'Cancelled' && !window.confirm(`Cancel order ${order.order_number}?`)) return
    setMessage('')
    setError('')
    try {
      await adminRequest(`/api/admin/orders/${order.id}`, token, onUnauthorized, {
        method: 'PATCH',
        body: JSON.stringify({ order_status: status }),
      })
      setOrders((current) => current.map((item) => item.id === order.id ? { ...item, order_status: status } : item))
      setMessage(`Order ${order.order_number} updated to ${status}.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update this order.')
    }
  }

  return (
    <div className="admin-content">
      <ScreenHeader title="Orders" description="Review each order and move it along with one tap." />
      <div className="list-toolbar">
        <label className="search-control"><Search size={20} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search orders, customers or items" /></label>
        <select aria-label="Filter by order status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option>All statuses</option>{orderStatuses.map((status) => <option key={status}>{status}</option>)}
        </select>
        <select aria-label="Filter by payment status" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}>
          <option>All payments</option><option>Paid</option><option>Pending</option><option>Failed</option>
        </select>
        <button className={`filter-chip${todayOnly ? ' selected' : ''}`} onClick={() => setTodayOnly(!todayOnly)} aria-pressed={todayOnly}>Today</button>
      </div>
      {message && <div className="notice notice-success"><Check size={18} />{message}</div>}
      {error && <div className="notice notice-error" role="alert"><AlertCircle size={18} />{error}</div>}
      {loading ? <LoadingState label="Loading orders…" /> : filteredOrders.length ? (
        <div className="order-list">{filteredOrders.map((order) => {
          const next = nextOrderStatus[order.order_status]
          return (
            <article className="order-card" key={order.id}>
              <div className="order-card-top">
                <div><span className="order-number">{order.order_number}</span><small>{new Date(`${order.created_at}${/(?:Z|[+-]\d{2}:\d{2})$/i.test(order.created_at) ? '' : 'Z'}`).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
                <strong className="order-total">{formatPrice(order.total)}</strong>
              </div>
              <div className="order-customer"><strong>{order.customer || 'Customer'}</strong><span>{order.payment_status}</span></div>
              <ul className="order-items">{order.items.length ? order.items.map((item, index) => (
                <li key={`${order.id}-${index}`}><span>{item.name} · {item.weight}</span><b>× {item.quantity}</b></li>
              )) : <li><span>Item details unavailable</span></li>}</ul>
              <div className="order-contact">
                {order.phone && <a className="button-secondary" href={`tel:${order.phone.replace(/[^\d+]/g, '')}`}><Phone size={18} />Call</a>}
                {order.phone && <a className="button-secondary" href={`https://wa.me/${order.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><MessageCircle size={18} />WhatsApp</a>}
                <span className={`status-pill status-${order.order_status.toLowerCase().replace(/\s/g, '-')}`}>{order.order_status}</span>
              </div>
              <details className="customer-details">
                <summary>Customer details</summary>
                <p>{order.phone || 'No phone'}{order.email ? ` · ${order.email}` : ''}</p>
                <p>{[order.address, order.city, order.state, order.pincode].filter(Boolean).join(', ') || 'No address provided'}</p>
              </details>
              <div className="order-actions">
                {next && <button className="button-primary" onClick={() => void changeStatus(order, next)}>Mark {next}<ArrowUpRight size={18} /></button>}
                {order.order_status !== 'Cancelled' && order.order_status !== 'Delivered' && <button className="button-danger" onClick={() => void changeStatus(order, 'Cancelled')}>Cancel order</button>}
              </div>
            </article>
          )
        })}</div>
      ) : <EmptyState>{orders.length ? 'No orders match these filters.' : 'No orders yet.'}</EmptyState>}
    </div>
  )
}

function productPhoto(product: AdminProduct, weight: string) {
  const key = weight.toLowerCase().replace(/\s/g, '')
  if (key === '500g') return '/bhoomi-500g.jpg'
  if (key === '1kg') return '/bhoomi-1kg.jpg'
  return product.image_url || '/bhoomi-pack.jpg'
}

function ProductsScreen({ token, onUnauthorized, lowStockOnly }: { token: string; onUnauthorized: () => void; lowStockOnly: boolean }) {
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [drafts, setDrafts] = useState<Record<number, DraftVariant>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState<number | null>(null)
  const [savedId, setSavedId] = useState<number | null>(null)
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await adminRequest<AdminProduct[]>('/api/products', token, onUnauthorized)
      setProducts(data)
      setDrafts(Object.fromEntries(data.flatMap((product) => product.variants.map((variant) => [
        variant.id,
        { price: String(variant.price), stock: variant.stock },
      ]))))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load products.')
    } finally {
      setLoading(false)
    }
  }, [token, onUnauthorized])
  useEffect(() => { void load() }, [load])

  const updateDraft = (id: number, patch: Partial<DraftVariant>) => {
    setSavedId(null)
    setDrafts((current) => ({ ...current, [id]: { ...current[id], ...patch } }))
  }

  const saveVariant = async (product: AdminProduct, variant: AdminProduct['variants'][number]) => {
    const draft = drafts[variant.id]
    setSavingId(variant.id)
    setError('')
    try {
      const updated = await adminRequest<{ id: number; name: string; price: number; stock: number }>(
        `/api/admin/variants/${variant.id}`,
        token,
        onUnauthorized,
        { method: 'PATCH', body: JSON.stringify({ price: Number(draft.price), stock: Number(draft.stock) }) },
      )
      setProducts((current) => current.map((item) => item.id !== product.id ? item : {
        ...item,
        variants: item.variants.map((size) => size.id === variant.id ? { ...size, price: String(updated.price), stock: updated.stock } : size),
      }))
      setDrafts((current) => ({ ...current, [variant.id]: { price: String(updated.price), stock: updated.stock } }))
      setSavedId(variant.id)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save product changes.')
    } finally {
      setSavingId(null)
    }
  }

  const variants = products.flatMap((product) => product.variants.map((variant) => ({ product, variant })))
    .filter(({ variant }) => !lowStockOnly || variant.stock < 20)

  return (
    <div className="admin-content">
      <ScreenHeader title="Products" description="Adjust the price and stock for each pack size." />
      {error && <div className="notice notice-error" role="alert"><AlertCircle size={18} />{error}<button className="notice-retry" onClick={() => void load()}>Reload</button></div>}
      {loading ? <LoadingState label="Loading pack details…" /> : variants.length ? (
        <div className="product-admin-grid">{variants.map(({ product, variant }) => {
          const draft = drafts[variant.id] || { price: String(variant.price), stock: variant.stock }
          const dirty = Number(draft.price) !== Number(variant.price) || draft.stock !== variant.stock
          return (
            <article className="product-admin-card" key={variant.id}>
              <div className="product-admin-photo"><img src={productPhoto(product, variant.name)} alt={`${product.name} ${variant.name} pack`} /></div>
              <div className="product-admin-info">
                <span className="product-eyebrow">Bhoomi Clay Natural Dry Clay</span>
                <h3>{variant.name}</h3>
                <label className="field-label">Price<input type="number" min="0" step="0.01" value={draft.price} onChange={(event) => updateDraft(variant.id, { price: event.target.value })} /></label>
                <div className="stock-editor"><span><strong>{draft.stock}</strong><small>in stock</small></span><div className="stock-buttons">
                  <button className="step-button" aria-label={`Decrease ${variant.name} stock`} onClick={() => updateDraft(variant.id, { stock: Math.max(0, draft.stock - 1) })}><Minus /></button>
                  <button className="step-button" aria-label={`Increase ${variant.name} stock`} onClick={() => updateDraft(variant.id, { stock: draft.stock + 1 })}><Plus /></button>
                </div></div>
                <label className="field-label">Set exact stock<input type="number" min="0" step="1" value={draft.stock} onChange={(event) => updateDraft(variant.id, { stock: Math.max(0, Number(event.target.value)) })} /></label>
                <div className="save-row">
                  <button className="button-primary" disabled={!dirty || savingId === variant.id} onClick={() => void saveVariant(product, variant)}>
                    <Check size={18} />{savingId === variant.id ? 'Saving…' : 'Save changes'}
                  </button>
                  {savedId === variant.id && <SavedMessage />}
                </div>
              </div>
            </article>
          )
        })}</div>
      ) : !error ? <EmptyState>No active product sizes were found.</EmptyState> : null}
    </div>
  )
}

function EnquiriesScreen({ token, onUnauthorized, initialStatus }: { token: string; onUnauthorized: () => void; initialStatus?: string }) {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState(initialStatus || 'All enquiries')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savedId, setSavedId] = useState<number | null>(null)
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setEnquiries(await adminRequest<Enquiry[]>('/api/admin/enquiries', token, onUnauthorized))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load enquiries.')
    } finally {
      setLoading(false)
    }
  }, [token, onUnauthorized])
  useEffect(() => { void load() }, [load])
  const updateStatus = async (enquiry: Enquiry, status: string) => {
    setError('')
    try {
      await adminRequest(`/api/admin/enquiries/${enquiry.id}`, token, onUnauthorized, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setEnquiries((current) => current.map((item) => item.id === enquiry.id ? { ...item, status } : item))
      setSavedId(enquiry.id)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the enquiry.')
    }
  }
  const filtered = enquiries.filter((enquiry) => {
    const matchesFilter = filter === 'All enquiries' || enquiry.status === filter
    const query = search.toLowerCase().trim()
    const matchesSearch = !query || [enquiry.school_name, enquiry.contact_person, enquiry.phone, enquiry.location].some((value) => value.toLowerCase().includes(query))
    return matchesFilter && matchesSearch
  })

  return (
    <div className="admin-content">
      <ScreenHeader title="School enquiries" description="Follow up with schools and workshop coordinators." />
      <div className="list-toolbar">
        <label className="search-control"><Search size={20} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search schools or contacts" /></label>
        <select aria-label="Filter enquiries" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option>All enquiries</option><option>New</option><option>Contacted</option><option>Closed</option>
        </select>
      </div>
      {error && <div className="notice notice-error" role="alert"><AlertCircle size={18} />{error}<button className="notice-retry" onClick={() => void load()}>Try again</button></div>}
      {loading ? <LoadingState label="Loading school enquiries…" /> : filtered.length ? (
        <div className="enquiry-list">{filtered.map((enquiry) => (
          <article className="enquiry-card" key={enquiry.id}>
            <div className="enquiry-card-heading"><div><span className="status-pill">{enquiry.status}</span><h3>{enquiry.school_name}</h3></div><span>{enquiry.student_count} students</span></div>
            <p className="enquiry-contact-name">{enquiry.contact_person}</p>
            <div className="enquiry-details">
              <span><Phone size={17} />{enquiry.phone}</span>
              <span><Store size={17} />{enquiry.location}</span>
              <span>{enquiry.email}</span>
            </div>
            {enquiry.message && <p className="enquiry-message">{enquiry.message}</p>}
            <div className="enquiry-actions">
              <a className="button-secondary" href={`tel:${enquiry.phone.replace(/[^\d+]/g, '')}`}><Phone size={18} />Call</a>
              <a className="button-secondary" href={`https://wa.me/${enquiry.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><MessageCircle size={18} />WhatsApp</a>
              {enquiry.status !== 'Contacted' && enquiry.status !== 'Closed' && <button className="button-secondary" onClick={() => void updateStatus(enquiry, 'Contacted')}>Mark contacted</button>}
              {enquiry.status !== 'Closed' && <button className="button-primary" onClick={() => void updateStatus(enquiry, 'Closed')}>Close enquiry</button>}
              {savedId === enquiry.id && <SavedMessage />}
            </div>
          </article>
        ))}</div>
      ) : !error ? <EmptyState>{enquiries.length ? 'No enquiries match this search.' : 'No school enquiries yet.'}</EmptyState> : null}
    </div>
  )
}

function WebsiteScreen({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setSettings(await adminRequest<Record<string, string>>('/api/admin/settings', token, onUnauthorized))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load website details.')
    } finally {
      setLoading(false)
    }
  }, [token, onUnauthorized])
  useEffect(() => { void load() }, [load])

  const setField = (key: string, value: string) => {
    setSaved(false)
    setSettings((current) => ({ ...current, [key]: value }))
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSaved(false)
    try {
      await adminRequest('/api/admin/settings', token, onUnauthorized, {
        method: 'PUT',
        body: JSON.stringify({
          hero_malayalam: settings.hero_malayalam || '',
          hero_tagline: settings.hero_tagline || '',
          contact_phone: settings.contact_phone || '',
          whatsapp_number: settings.whatsapp_number || '',
        }),
      })
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save website details.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="admin-content">
      <ScreenHeader title="Website text & contacts" description="Edit the storefront headline and how customers reach you." />
      {loading ? <LoadingState label="Loading published website details…" /> : error && !settings ? <ErrorState error={error} onRetry={() => void load()} /> : (
        <form className="website-form content-card" onSubmit={submit}>
          <label className="field-label">Malayalam headline<input value={settings.hero_malayalam || ''} onChange={(event) => setField('hero_malayalam', event.target.value)} placeholder="ജീവനുള്ള മണ്ണ്" /></label>
          <label className="field-label">Main headline<input value={settings.hero_tagline || ''} onChange={(event) => setField('hero_tagline', event.target.value)} placeholder="One grain. A world awakens." /></label>
          <label className="field-label">Contact phone<input type="tel" value={settings.contact_phone || ''} onChange={(event) => setField('contact_phone', event.target.value)} placeholder="+91…" /></label>
          <label className="field-label">WhatsApp number<input type="tel" value={settings.whatsapp_number || ''} onChange={(event) => setField('whatsapp_number', event.target.value)} placeholder="Country code + number" /></label>
          {error && <div className="notice notice-error" role="alert"><AlertCircle size={18} />{error}</div>}
          <div className="website-save-row"><button className="button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save website details'}</button>{saved && <SavedMessage />}</div>
        </form>
      )}
    </div>
  )
}
