import { formatINR } from '../lib/utils'
import { Package, ShoppingCart, Wrench, AlertTriangle, TrendingUp, Brain, Box, Loader2 } from 'lucide-react'
import api from '../lib/axios'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { EchoButton } from '../components/echo/EchoButton'
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend
} from 'recharts'

const Dashboard = () => {
  const queryClient = useQueryClient()

  const { data: summaryData, isLoading: isLoadingSummary } = useQuery({
    queryKey: ['dashboardSummary'],
    queryFn: async () => {
      const res = await api.get('/dashboard/summary')
      return res.data.data
    }
  })

  const { data: ariaSuggestionsData, isLoading: isLoadingAria } = useQuery({
    queryKey: ['ariaQueue'],
    queryFn: async () => {
      const res = await api.get('/purchases/aria-queue')
      return res.data.data.suggestions
    }
  })

  const approveMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.post(`/purchases/aria-queue/${id}/approve`, { approvedById: 'admin' })
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      queryClient.invalidateQueries({ queryKey: ['ariaQueue'] })
      alert("ARIA Suggestion Approved and Purchase Order created!")
    }
  })

  if (isLoadingSummary || isLoadingAria) {
    return <div className="flex h-[80vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
  }

  const summary = {
    totalInventoryValue: summaryData?.totalInventoryValue || 0,
    totalSKUs: summaryData?.totalSKUs || 0,
    pendingSalesOrders: summaryData?.pendingSalesOrders || 0,
    pendingPurchaseOrders: summaryData?.pendingPurchaseOrders || 0,
    activeWIPBatches: summaryData?.activeWIPBatches || 0,
    ariaAlerts: summaryData?.ariaAlerts || 0
  }

  const flowMapData = summaryData?.flowMapData || []
  const ariaRecommendations = ariaSuggestionsData || []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Dashboard</h1>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Total Inventory Value</p>
              <p className="text-2xl font-bold">{formatINR(summary.totalInventoryValue)}</p>
            </div>
            <Package className="w-8 h-8 text-primary" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Total SKUs</p>
              <p className="text-2xl font-bold">{summary.totalSKUs}</p>
            </div>
            <Box className="w-8 h-8 text-primary" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Pending Sales Orders</p>
              <p className="text-2xl font-bold">{summary.pendingSalesOrders}</p>
            </div>
            <ShoppingCart className="w-8 h-8 text-primary" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Pending Purchase Orders</p>
              <p className="text-2xl font-bold">{summary.pendingPurchaseOrders}</p>
            </div>
            <ShoppingCart className="w-8 h-8 text-primary" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Active WIP Batches</p>
              <p className="text-2xl font-bold">{summary.activeWIPBatches}</p>
            </div>
            <Wrench className="w-8 h-8 text-primary" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">ARIA Alerts</p>
              <p className="text-2xl font-bold">{summary.ariaAlerts}</p>
            </div>
            <AlertTriangle className="w-8 h-8 text-destructive" />
          </div>
        </div>
      </div>

      {/* FlowMap */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <TrendingUp className="w-5 h-5" />
          FlowMap - Inventory Flow
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Product</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">Available</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">Committed</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">Projected</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">Safety Stock</th>
                <th className="text-center p-3 text-sm font-medium text-muted-foreground">Status</th>
              </tr>
            </thead>
            <tbody>
              {flowMapData.map((item: any) => {
                const projected = item.projected
                const status = item.available < item.safetyStock ? 'critical' : item.available < item.safetyStock * 2 ? 'warning' : 'ok'
                return (
                  <tr key={item.code} className="border-b border-border">
                    <td className="p-3">
                      <div className="font-medium">{item.code}</div>
                      <div className="text-sm text-muted-foreground">{item.name}</div>
                    </td>
                    <td className="text-right p-3">{item.available}</td>
                    <td className="text-right p-3">{item.committed}</td>
                    <td className="text-right p-3">{projected}</td>
                    <td className="text-right p-3">{item.safetyStock}</td>
                    <td className="text-center p-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                        status === 'critical' ? 'bg-destructive text-destructive-foreground' :
                        status === 'warning' ? 'bg-yellow-500 text-white' :
                        'bg-green-500 text-white'
                      }`}>
                        {status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ARIA Recommendations */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Brain className="w-5 h-5" />
          ARIA - Autonomous Reorder Intelligence
        </h2>
          {ariaRecommendations.length === 0 ? (
            <p className="text-sm text-muted-foreground p-4">No pending ARIA suggestions.</p>
          ) : ariaRecommendations.map((rec: any) => (
            <div key={rec.id} className="flex items-center justify-between p-4 bg-accent rounded-lg">
              <div>
                <p className="font-medium">{rec.product}</p>
                {rec.suggestedQty ? `Suggesting: ${rec.suggestedQty} Units` : ''} - <span className="text-sm text-muted-foreground">{rec.reasoning}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className={`px-3 py-1 rounded-full text-xs font-medium bg-yellow-500 text-white`}>
                  ACTION NEEDED
                </span>
                <button 
                  onClick={() => approveMutation.mutate(rec.id)}
                  disabled={approveMutation.isPending}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-50"
                >
                  {approveMutation.isPending ? 'Processing...' : 'Approve Reorder'}
                </button>
              </div>
            </div>
          ))}
      </div>

      {/* Forecast Chart */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">Demand Forecast - Next 90 Days</h2>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={summaryData?.forecasts || []}
              margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="colorPredicted" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.8}/>
                  <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.1}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis 
                dataKey="date" 
                tick={{ fontSize: 12 }}
                tickFormatter={(value) => {
                  const date = new Date(value)
                  return `${date.getDate()}/${date.getMonth() + 1}`
                }}
              />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: 'hsl(var(--card))', 
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '8px'
                }}
                formatter={(value: number) => [value, 'Predicted Demand']}
              />
              <Legend />
              <Area 
                type="monotone" 
                dataKey="predicted" 
                stroke="#7C3AED" 
                fillOpacity={1} 
                fill="url(#colorPredicted)" 
                name="AI Predicted Demand"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-muted-foreground mt-2 text-center">
          Purple line shows AI-predicted demand using Prophet/ARIMA forecasting models
        </p>
      </div>

      {/* ECHO Assistant */}
      <EchoButton />
    </div>
  )
}

export default Dashboard
