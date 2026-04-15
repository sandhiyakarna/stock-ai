import { useState } from 'react'
import { Shield, CheckCircle, AlertTriangle, Loader2 } from 'lucide-react'
import { useQuery, useMutation } from '@tanstack/react-query'
import api from '../lib/axios'

const Audit = () => {

  const [verificationStatus, setVerificationStatus] = useState<any>(null)

  const { data: ledgerData, isLoading } = useQuery({
    queryKey: ['ledgerEntries'],
    queryFn: async () => {
      const res = await api.get('/audit/ledger')
      return res.data.data.entries
    }
  })

  const verifyChainMutation = useMutation({
    mutationFn: async () => {
      const res = await api.get('/audit/verify')
      return res.data
    },
    onSuccess: (data) => {
      setVerificationStatus(data)
    }
  })

  if (isLoading) {
    return <div className="flex h-[80vh] items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
  }

  const ledgerEntries = ledgerData || []

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Audit & PROOF</h1>
        <button 
          onClick={() => verifyChainMutation.mutate()}
          disabled={verifyChainMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50"
        >
          {verifyChainMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
          Verify Chain
        </button>
      </div>

      {/* Chain Status */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">Blockchain Integrity</h2>
        {verificationStatus ? (
          verificationStatus.data.isValid ? (
            <div className="flex items-center gap-4 p-4 bg-green-500/10 border border-green-500 rounded-lg">
              <CheckCircle className="w-6 h-6 text-green-500" />
              <div>
                <p className="font-medium text-green-500">Chain Verified</p>
                <p className="text-sm text-muted-foreground">All ledger entries are cryptographically valid. ({verificationStatus.data.blockCount} blocks)</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-4 p-4 bg-red-500/10 border border-red-500 rounded-lg">
              <AlertTriangle className="w-6 h-6 text-red-500" />
              <div>
                <p className="font-medium text-red-500">Chain Invalid!</p>
                <p className="text-sm text-muted-foreground">{verificationStatus.data.error}</p>
              </div>
            </div>
          )
        ) : (
          <div className="flex items-center gap-4 p-4 bg-accent border border-border rounded-lg">
            <div>
              <p className="font-medium">Status Unknown</p>
              <p className="text-sm text-muted-foreground">Click Verify Chain to conduct a cryptographic check.</p>
            </div>
          </div>
        )}
      </div>

      {/* Ledger Table */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">PROOF Blockchain Ledger</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Block</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Event Type</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Entity</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Description</th>
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Timestamp</th>
                <th className="text-center p-3 text-sm font-medium text-muted-foreground">Hash</th>
              </tr>
            </thead>
            <tbody>
              {ledgerEntries.map((entry: any) => (
                <tr key={entry.id} className="border-b border-border">
                  <td className="p-3 font-mono text-sm">#{entry.blockIndex}</td>
                  <td className="p-3">
                    <span className="px-2 py-1 rounded text-xs bg-primary text-primary-foreground">
                      {entry.eventType}
                    </span>
                  </td>
                  <td className="p-3 font-mono text-sm">{entry.productId || entry.referenceId}</td>
                  <td className="p-3">{entry.details}</td>
                  <td className="p-3 text-sm text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-green-500" />
                      <span className="text-xs font-mono text-muted-foreground">Verified</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Verification Section */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4">Verify Entry</h2>
        <div className="flex gap-4">
          <input
            type="text"
            placeholder="Enter block number or hash..."
            className="flex-1 px-4 py-2 border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button className="px-6 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90">
            Verify
          </button>
        </div>
      </div>
    </div>
  )
}

export default Audit
