import { useState } from 'react'
import { Plus, Loader2, X } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/axios'

const SalesOrders = () => {
  const queryClient = useQueryClient()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [newOrder, setNewOrder] = useState({ orderNo: '', totalAmount: 0 })

  const { data: ordersData, isLoading } = useQuery({
    queryKey: ['salesOrders'],
    queryFn: async () => {
      const res = await api.get('/sales')
      return res.data.data.orders
    }
  })

  const addOrderMutation = useMutation({
    mutationFn: async (order: any) => {
      // Don't send customerId - backend will auto-assign first available customer
      const payload = {
        orderNo: order.orderNo || `SO-${Date.now()}`,
        totalAmount: Number(order.totalAmount),
        gstAmount: 0,
        items: []
      }
      console.log('Creating order with payload:', payload)
      const res = await api.post('/sales', payload)
      console.log('Order created:', res.data)
      return res.data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['salesOrders'] })
      setIsModalOpen(false)
      setNewOrder({ orderNo: '', totalAmount: 0 })
      alert(`✅ Order created successfully!\n\nOrder No: ${data.data.order.orderNo}\nCustomer: ${data.data.order.customer?.name || 'Auto-assigned'}\nStatus: QUOTATION\nAmount: ₹${data.data.order.totalAmount}`)
    },
    onError: (error: any) => {
      console.error('Order creation error:', error)
      const errorMsg = error.response?.data?.error || error.message || 'Unknown error'
      alert(`❌ Failed to create order:\n${errorMsg}`)
    }
  })

  const orders = ordersData || []

  if (isLoading) {
    return <div className="flex h-[80vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
  }

  const columns = ['QUOTATION', 'PACKING', 'DISPATCHED', 'DELIVERED', 'CANCELLED']

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Sales Orders</h1>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
        >
          <Plus className="w-4 h-4" />
          Create Order
        </button>
      </div>

      {/* Kanban Pipeline */}
      <div className="grid grid-cols-5 gap-4">
        {columns.map((column) => (
          <div key={column} className="bg-muted rounded-lg p-4">
            <h3 className="font-semibold mb-4">{column}</h3>
            <div className="space-y-3">
              {orders
                .filter((order: any) => order.status === column)
                .map((order: any) => (
                  <div key={order.id} className="bg-card border border-border rounded-lg p-4">
                    <div className="font-medium">{order.orderNo}</div>
                    <div className="text-sm text-muted-foreground">{order.customer?.name || 'Unknown'}</div>
                    <div className="mt-2 text-sm text-muted-foreground">Items: {order.items?.length || 0}</div>
                    <div className="mt-2 font-semibold">₹{(order.totalAmount || 0).toFixed(2)}</div>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      {/* Add Order Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card w-full max-w-md p-6 rounded-lg shadow-lg">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold">Create Sales Order</h2>
              <button onClick={() => setIsModalOpen(false)}><X className="w-5 h-5 text-muted-foreground" /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Order Number (Optional)</label>
                <input 
                  type="text" 
                  placeholder={`SO-${Date.now()}`}
                  className="w-full p-2 border rounded" 
                  value={newOrder.orderNo} 
                  onChange={e => setNewOrder({...newOrder, orderNo: e.target.value})} 
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Total Amount (₹)</label>
                <input 
                  type="number" 
                  className="w-full p-2 border rounded" 
                  value={newOrder.totalAmount} 
                  onChange={e => setNewOrder({...newOrder, totalAmount: Number(e.target.value)})} 
                />
              </div>
              <p className="text-xs text-muted-foreground">Note: Attaching specific items requires the advanced editor.</p>
              <button 
                onClick={() => addOrderMutation.mutate(newOrder)}
                disabled={addOrderMutation.isPending || !newOrder.totalAmount}
                className="w-full py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 mt-4"
              >
                {addOrderMutation.isPending ? 'Saving...' : 'Create Basic Order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default SalesOrders
