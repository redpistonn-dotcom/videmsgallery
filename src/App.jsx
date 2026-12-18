import { lazy, Suspense, useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ToastProvider } from './components/ui/Toast'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { WishlistProvider } from './context/WishlistContext'
import Header from './components/Header'
import Footer from './components/Footer'
import CartDrawer from './components/CartDrawer'
import RequireAuth from './components/RequireAuth'
import { Skel } from './components/ui/States'
import Home from './pages/Home'
import Shop from './pages/Shop'
import Product from './pages/Product'
import Combo from './pages/Combo'
import Cart from './pages/Cart'
import NotFound from './pages/NotFound'
import { track } from './lib/analytics'

// Less-visited pages are split out of the main bundle.
const Checkout = lazy(() => import('./pages/Checkout'))
const TestPayment = lazy(() => import('./pages/TestPayment'))
const Order = lazy(() => import('./pages/Order').then((m) => ({ default: m.default })))
const Track = lazy(() => import('./pages/Order').then((m) => ({ default: m.Track })))
const Wishlist = lazy(() => import('./pages/Wishlist'))
const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Forgot = lazy(() => import('./pages/Recovery').then((m) => ({ default: m.ForgotPassword })))
const AccountLayout = lazy(() => import('./pages/account/Account'))
const Profile = lazy(() => import('./pages/account/Account').then((m) => ({ default: m.Profile })))
const Addresses = lazy(() => import('./pages/account/Addresses'))
const OrdersList = lazy(() => import('./pages/account/Orders').then((m) => ({ default: m.OrdersList })))
const OrderDetail = lazy(() => import('./pages/account/Orders').then((m) => ({ default: m.OrderDetail })))
const AccountReviews = lazy(() => import('./pages/account/Reviews'))
const Invoice = lazy(() => import('./pages/Invoice'))
const Unsubscribe = lazy(() => import('./pages/Unsubscribe'))

// Route changes: scroll to top, record the page view, and move focus to the new page's heading (skipped on first load)
// so keyboard and screen-reader users land at the start of the new content instead of on a link that no longer exists.
function RouteEffects() {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    track('page_view', { path: pathname })
    if (first.current) { first.current = false; return undefined }
    const t = setTimeout(() => {
      const h = document.querySelector('#content h1') || document.getElementById('content')
      if (h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }) }
    }, 60)
    return () => clearTimeout(t)
  }, [pathname])
  return null
}

const PageSkeleton = () => (
  <main className="wrap shop" role="status" aria-busy="true" aria-label="Loading page"><Skel w="30%" h={40} /><Skel w="100%" h={240} r="26px" className="fill-w" /></main>
)

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <WishlistProvider>
            <CartProvider>
              <RouteEffects />
              <Header />
              <div id="content" tabIndex={-1}>
                <Suspense fallback={<PageSkeleton />}>
                  <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/shop" element={<Shop />} />
                    <Route path="/combo/:slug" element={<Combo />} />
                    <Route path="/product/:slug" element={<Product />} />
                    <Route path="/wishlist" element={<Wishlist />} />
                    <Route path="/cart" element={<Cart />} />
                    <Route path="/test-payment" element={<TestPayment />} />
                    <Route path="/order/:orderNo" element={<Order />} />
                    <Route path="/order/:orderNo/invoice" element={<Invoice />} />
                    <Route path="/unsubscribe" element={<Unsubscribe />} />
                    <Route path="/track" element={<Track />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/forgot-password" element={<Forgot />} />
                    <Route path="/reset-password" element={<Navigate to="/forgot-password" replace />} />
                    <Route element={<RequireAuth />}>
                      <Route path="/checkout" element={<Checkout />} />
                      <Route path="/account" element={<AccountLayout />}>
                        <Route index element={<Profile />} />
                        <Route path="addresses" element={<Addresses />} />
                        <Route path="orders" element={<OrdersList />} />
                        <Route path="orders/:orderNo" element={<OrderDetail />} />
                        <Route path="reviews" element={<AccountReviews />} />
                      </Route>
                    </Route>
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </div>
              <Footer />
              <CartDrawer />
            </CartProvider>
          </WishlistProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
