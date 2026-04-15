import { useState } from 'react'
import { Wrench, Play, CheckCircle, Loader2, X } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/axios'

const Manufacturing = () => {
  const queryClient = useQueryClient()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [newBatch, setNewBatch] = useState({ name: '', priority: 'MEDIUM' })

  const { data: batchesData, isLoading } = useQuery({
    queryKey: ['manufacturingBatches'],
    queryFn: async () => {
      const res = await api.get('/manufacturing')
      return res.data.data.batches
    }
  })

  const createBatchMutation = useMutation({
    mutationFn: async (batch: any) => {
      const payload = {
        name: batch.name,
        batchNo: `WIP-${Date.now()}`,
        priority: batch.priority,
        status: 'PENDING',
        inputs: []
      }
      const res = await api.post('/manufacturing', payload)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['manufacturingBatches'] })
      setIsModalOpen(false)
      setNewBatch({ name: '', priority: 'MEDIUM' })
    }
  })

  const startBatchMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.put(`/manufacturing/${id}/start`)
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['manufacturingBatches'] })
    }
  })

  if (isLoading) {
    return <div className="flex h-[80vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
  }

  const batches = batchesData || []

  const columns = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Manufacturing</h1>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90"
        >
          <Wrench className="w-4 h-4" />
          Start New Batch
        </button>
      </div>

      {/* WIP Kanban */}
      <div className="grid grid-cols-4 gap-4">
        {columns.map((column) => (
          <div key={column} className="bg-muted rounded-lg p-4">
            <h3 className="font-semibold mb-4">{column}</h3>
            <div className="space-y-3">
              {batches
                .filter((batch: any) => batch.status === column)
                .map((batch: any) => (
                  <div key={batch.id} className="bg-card border border-border rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="font-medium">{batch.batchNo}</div>
                      {batch.status === 'PENDING' && (
                        <button 
                          onClick={() => startBatchMutation.mutate(batch.id)}
                          disabled={startBatchMutation.isPending}
                          className="p-1 bg-primary text-primary-foreground rounded hover:bg-primary/90 disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground mb-3">{batch.name}</div>
                    {batch.status === 'IN_PROGRESS' && (
                      <div className="w-full bg-muted rounded-full h-2">
                        <div
                          className="bg-primary h-2 rounded-full transition-all"
                          style={{ width: `50%` }} // API doesn't compute percent yet
                        />
                      </div>
                    )}
                    {batch.status === 'COMPLETED' && (
                      <div className="flex items-center gap-1 text-green-500 text-sm">
                        <CheckCircle className="w-4 h-4" />
                        Completed
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>

      {/* NexaTwin Simulation */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">NexaTwin Simulation</h2>
        <div className="grid grid-cols-3 gap-4">
          <button className="p-4 border border-border rounded-lg hover:bg-accent transition-colors">
            <div className="font-medium">Large Order Scenario</div>
            <div className="text-sm text-muted-foreground">Simulate bulk order impact</div>
          </button>
          <button className="p-4 border border-border rounded-lg hover:bg-accent transition-colors">
            <div className="font-medium">Supplier Delay Scenario</div>
            <div className="text-sm text-muted-foreground">Simulate delayed shipments</div>
          </button>
          <button className="p-4 border border-border rounded-lg hover:bg-accent transition-colors">
            <div className="font-medium">Production Increase</div>
            <div className="text-sm text-muted-foreground">Simulate capacity boost</div>
          </button>
        </div>
      </div>

      {/* Add Batch Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card w-full max-w-md p-6 rounded-lg shadow-lg">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold">Start New Batch</h2>
              <button onClick={() => setIsModalOpen(false)}><X className="w-5 h-5 text-muted-foreground" /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Batch Name</label>
                <input 
                  type="text" 
                  className="w-full p-2 border rounded" 
                  value={newBatch.name} 
                  onChange={e => setNewBatch({...newBatch, name: e.target.value})} 
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Priority</label>
                <select 
                  className="w-full p-2 border rounded" 
                  value={newBatch.priority} 
                  onChange={e => setNewBatch({...newBatch, priority: e.target.value})}
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                </select>
              </div>
              <button 
                onClick={() => createBatchMutation.mutate(newBatch)}
                disabled={createBatchMutation.isPending || !newBatch.name}
                className="w-full py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 mt-4"
              >
                {createBatchMutation.isPending ? 'Saving...' : 'Create Batch'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Manufacturing
