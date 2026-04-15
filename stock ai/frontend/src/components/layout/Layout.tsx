import { NavLink, useNavigate } from 'react-router-dom'
import { Layout as LayoutIcon, Package, ShoppingCart, Wrench, Brain, Shield, Truck, Factory, LogOut } from 'lucide-react'
import { ReactNode } from 'react'
import { EchoButton } from '../echo/EchoButton'

interface LayoutProps {
  children?: ReactNode
}

const navItems = [
  { path: '/dashboard', icon: LayoutIcon, label: 'Dashboard' },
  { path: '/products', icon: Package, label: 'Products' },
  { path: '/sales', icon: ShoppingCart, label: 'Sales Orders' },
  { path: '/purchases', icon: Truck, label: 'Purchase Orders' },
  { path: '/manufacturing', icon: Factory, label: 'Manufacturing' },
  { path: '/intelligence', icon: Brain, label: 'Intelligence' },
  { path: '/audit', icon: Shield, label: 'Audit / PROOF' },
]

const Layout = ({ children }: LayoutProps) => {
  const navigate = useNavigate()

  const handleLogout = () => {
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    navigate('/login')
  }

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <aside className="w-64 bg-card border-r border-border flex flex-col">
        <div className="p-6 border-b border-border">
          <h1 className="text-xl font-bold text-foreground">NexaStock AI</h1>
          <p className="text-sm text-muted-foreground">Inventory Intelligence</p>
        </div>
        <nav className="flex-1 p-4 space-y-2">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  }`
                }
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </NavLink>
            )
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col">
        {/* Topbar */}
        <header className="h-16 border-b border-border bg-card flex items-center justify-between px-6">
          <h2 className="text-lg font-semibold">Welcome to NexaStock AI</h2>
          <div className="flex items-center gap-4">
            <div className="text-sm text-muted-foreground">Indian Rupee (₹)</div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-accent rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
            <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-sm font-medium">
              U
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto p-6">
          {children}
        </main>

        {/* ECHO Floating Assistant */}
        <EchoButton />
      </div>
    </div>
  )
}

export default Layout
