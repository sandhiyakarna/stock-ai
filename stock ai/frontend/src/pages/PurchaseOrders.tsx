import { useState } from 'react'
import { Brain, Star, Loader2, X } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/axios'

const PurchaseOrders = () => {
  const queryClient = useQueryClient()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [newOrder, setNewOrder] = useState({ supplierId: '', totalAmount: 0 })

  const { data: ordersData, isLoading: isLoadingOrders } = useQuery({
    queryKey: ['purchaseOrders'],
    queryFn: async () => {
      const res = await api.get('/purchases')
      return res.data.data.orders
    }
  })

  const { data: ariaQueueData, isLoading: isLoadingAria } = useQuery({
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
      queryClient.invalidateQueries({ queryKey: ['purchaseOrders'] })
      queryClient.invalidateQueries({ queryKey: ['ariaQueue'] })
    }
  })

  const addOrderMutation = useMutation({
    mutationFn: async (order: any) => {
      const payload = {
        orderNo: `PO-${Date.now()}`,
        supplierId: order.supplierId || 'clx0kbcow000108jzdf9g0nmg', // Needs real generic
        totalAmount: Number(order.totalAmount),
        items: []
      }
      const res = await api.post('/purchases', payload)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchaseOrders'] })
      setIsModalOpen(false)
      setNewOrder({ supplierId: '', totalAmount: 0 })
    }
  })

  if (isLoadingOrders || isLoadingAria) {
    return <div className="flex h-[80vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
  }

  const orders = ordersData || []
  const ariaQueue = ariaQueueData || []

  // Mock scorecard for now
  const supplierScorecard = [
    { name: 'Steel Corp', score: 0.92, reliability: 0.95, quality: 0.90 },
    { name: 'Copper Ltd', score: 0.88, reliability: 0.85, quality: 0.92 },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Purchase Orders</h1>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
        >
          Create PO
        </button>
      </div>

      {/* ARIA Queue */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Brain className="w-5 h-5" />
          ARIA - Pending Approvals
        </h2>
        <div className="space-y-3">
          {ariaQueue.length === 0 ? (
            <p className="text-sm text-muted-foreground p-4">No pending ARIA suggestions.</p>
          ) : ariaQueue.map((item: any) => (
            <div key={item.id} className="flex items-center justify-between p-4 bg-accent rounded-lg">
              <div>
                <p className="font-medium">{item.productId}</p>
                <p className="text-sm text-muted-foreground">{item.reasoning}</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="text-sm text-muted-foreground">Qty: {item.suggestedQty}</p>
                </div>
                <button 
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate(item.id)}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm disabled:opacity-50"
                >
                  {approveMutation.isPending ? 'Processing' : 'Approve'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Purchase Orders */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">Purchase Orders</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Order No</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Supplier</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">Total</th>
                <th className="text-center p-3 text-sm font-medium text-muted-foreground">Status</th>
                <th className="text-center p-3 text-sm font-medium text-muted-foreground">Source</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order: any) => (
                <tr key={order.id} className="border-b border-border">
                  <td className="p-3 font-medium">{order.orderNo}</td>
                  <td className="p-3">{order.supplier?.name || 'Unknown'}</td>
                  <td className="text-right p-3">₹{(order.totalAmount || 0).toFixed(2)}</td>
                  <td className="text-center p-3">
                    <span className="px-2 py-1 rounded-full text-xs bg-yellow-500 text-white">
                      {order.status}
                    </span>
                  </td>
                  <td className="text-center p-3">
                    {order.isAriaGenerated && (
                      <span className="flex items-center gap-1 justify-center text-xs text-primary">
                        <Brain className="w-3 h-3" />
                        ARIA
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Supplier Scorecard */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Star className="w-5 h-5" />
          Supplier Performance
        </h2>
        <div className="space-y-3">
          {supplierScorecard.map((supplier, idx) => (
            <div key={idx} className="flex items-center justify-between p-4 bg-accent rounded-lg">
              <div className="font-medium">{supplier.name}</div>
              <div className="flex items-center gap-6">
                <div className="text-center">
                  <p className="text-sm text-muted-foreground">Overall</p>
                  <p className="font-bold text-lg">{(supplier.score * 100).toFixed(0)}%</p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-muted-foreground">Reliability</p>
                  <p className="font-semibold">{(supplier.reliability * 100).toFixed(0)}%</p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-muted-foreground">Quality</p>
                  <p className="font-semibold">{(supplier.quality * 100).toFixed(0)}%</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add Order Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card w-full max-w-md p-6 rounded-lg shadow-lg">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold">Create Purchase Order</h2>
              <button onClick={() => setIsModalOpen(false)}><X className="w-5 h-5 text-muted-foreground" /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Total Amount (₹)</label>
                <input 
                  type="number" 
                  className="w-full p-2 border rounded" 
                  value={newOrder.totalAmount} 
                  onChange={e => setNewOrder({...newOrder, totalAmount: Number(e.target.value)})} 
                />
              </div>
              <button 
                onClick={() => addOrderMutation.mutate(newOrder)}
                disabled={addOrderMutation.isPending || !newOrder.totalAmount}
                className="w-full py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 mt-4"
              >
                {addOrderMutation.isPending ? 'Saving...' : 'Create Basic PO'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default PurchaseOrders
