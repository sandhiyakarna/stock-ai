import { useState } from 'react'
import { Search, Plus, Loader2, X } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/axios'
import { formatINR } from '../lib/utils'

const Products = () => {
  const queryClient = useQueryClient()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [newProduct, setNewProduct] = useState({ 
    code: '', 
    name: '', 
    quantity: 0, 
    price: 0, 
    unit: 'pcs',
    category: 'General',
    supplierId: '' 
  })

  // Fetch suppliers for dropdown
  const { data: suppliersData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => {
      const res = await api.get('/purchases')
      // Extract unique suppliers from purchase orders or fetch separately
      return res.data.data?.suppliers || []
    },
    enabled: isModalOpen
  })

  const { data: productsData, isLoading, error } = useQuery({
    queryKey: ['products'],
    queryFn: async () => {
      console.log('Fetching products...')
      const res = await api.get('/products')
      console.log('Products response:', res.data)
      return res.data.data.products
    }
  })

  // Debug error
  if (error) {
    console.error('Products fetch error:', error)
  }

  const addProductMutation = useMutation({
    mutationFn: async (product: any) => {
      const payload = {
        code: product.code,
        name: product.name,
        category: product.category || 'General',
        unit: product.unit || 'pcs',
        quantity: Number(product.quantity),
        costPrice: Number(product.price),
        sellingPrice: Number(product.price) * 1.5,
        supplierId: product.supplierId || undefined,
        isActive: true
      }
      const res = await api.post('/products', payload)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      setIsModalOpen(false)
      setNewProduct({ code: '', name: '', quantity: 0, price: 0, unit: 'pcs', category: 'General', supplierId: '' })
    },
    onError: (error: any) => {
      alert(error.response?.data?.error || 'Failed to create product')
    }
  })

  const products = productsData || []

  if (isLoading) {
    return <div className="flex h-[80vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
  }

  if (error) {
    return (
      <div className="flex h-[80vh] items-center justify-center flex-col gap-4">
        <div className="text-red-500 font-medium">Error loading products</div>
        <div className="text-sm text-muted-foreground max-w-md text-center">
          {(error as any)?.message || 'Unknown error'}
        </div>
        <button 
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-lg"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Products</h1>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Search and Filter */}
      <div className="flex gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search products by code or name..."
            className="w-full pl-10 pr-4 py-2 border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <table className="w-full">
          <thead className="bg-muted">
            <tr>
              <th className="text-left p-4 text-sm font-medium text-muted-foreground">Code</th>
              <th className="text-left p-4 text-sm font-medium text-muted-foreground">Name</th>
              <th className="text-right p-4 text-sm font-medium text-muted-foreground">Quantity</th>
              <th className="text-right p-4 text-sm font-medium text-muted-foreground">Price (₹)</th>
              <th className="text-center p-4 text-sm font-medium text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product: any) => (
              <tr key={product.id} className="border-b border-border hover:bg-accent">
                <td className="p-4 font-medium">{product.code}</td>
                <td className="p-4">{product.name}</td>
                <td className="text-right p-4">
                  <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs ${
                    product.quantity <= product.safetyStock ? 'bg-red-100 text-red-700' : 
                    product.quantity <= product.reorderPoint ? 'bg-yellow-100 text-yellow-700' : 
                    'bg-green-100 text-green-700'
                  }`}>
                    {product.quantity}
                  </span>
                </td>
                <td className="text-right p-4">{formatINR(product.costPrice || 0)}</td>
                <td className="text-center p-4">
                  <button className="text-primary hover:underline">View</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Product Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card w-full max-w-md p-6 rounded-lg shadow-lg">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold">Add New Product</h2>
              <button onClick={() => setIsModalOpen(false)}><X className="w-5 h-5 text-muted-foreground" /></button>
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Product Code *</label>
                  <input 
                    type="text" 
                    className="w-full p-2 border rounded" 
                    value={newProduct.code} 
                    onChange={e => setNewProduct({...newProduct, code: e.target.value})} 
                    placeholder="PROD-001"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Unit *</label>
                  <select 
                    className="w-full p-2 border rounded"
                    value={newProduct.unit}
                    onChange={e => setNewProduct({...newProduct, unit: e.target.value})}
                  >
                    <option value="pcs">Pieces (pcs)</option>
                    <option value="kg">Kilograms (kg)</option>
                    <option value="litre">Litres</option>
                    <option value="box">Box</option>
                    <option value="meter">Meters</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Product Name *</label>
                <input 
                  type="text" 
                  className="w-full p-2 border rounded" 
                  value={newProduct.name} 
                  onChange={e => setNewProduct({...newProduct, name: e.target.value})} 
                  placeholder="Enter product name"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Category</label>
                  <input 
                    type="text" 
                    className="w-full p-2 border rounded" 
                    value={newProduct.category} 
                    onChange={e => setNewProduct({...newProduct, category: e.target.value})} 
                    placeholder="General"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Initial Quantity</label>
                  <input 
                    type="number" 
                    className="w-full p-2 border rounded" 
                    value={newProduct.quantity} 
                    onChange={e => setNewProduct({...newProduct, quantity: Number(e.target.value)})} 
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Cost Price (₹) *</label>
                  <input 
                    type="number" 
                    className="w-full p-2 border rounded" 
                    value={newProduct.price} 
                    onChange={e => setNewProduct({...newProduct, price: Number(e.target.value)})} 
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Selling Price (₹)</label>
                  <input 
                    type="number" 
                    className="w-full p-2 border rounded bg-gray-50" 
                    value={(newProduct.price * 1.5).toFixed(2)} 
                    disabled
                  />
                </div>
              </div>
              <button 
                onClick={() => addProductMutation.mutate(newProduct)}
                disabled={addProductMutation.isPending || !newProduct.name || !newProduct.code}
                className="w-full py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 mt-4"
              >
                {addProductMutation.isPending ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Products
