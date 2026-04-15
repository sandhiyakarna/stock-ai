import { Brain, TrendingUp, AlertTriangle, Star, Settings, Loader2 } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import api from '../lib/axios'

const Intelligence = () => {


  const runSimulationMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/simulation/run', { scenario: 'BASELINE' })
      return res.data
    },
    onSuccess: () => {
      alert("Simulation Run Successfully!")
    },
    onError: () => {
      alert("Simulation Failed! Make sure AI Engine is running.")
    }
  })

  // Mock data for AI models
  const forecasts = [
    { product: 'Steel Rods', predicted30: 1500, predicted60: 2800, predicted90: 4200, confidence: 0.85 },
    { product: 'Copper Wire', predicted30: 800, predicted60: 1500, predicted90: 2300, confidence: 0.78 },
  ]

  const anomalies = [
    { product: 'Aluminum Sheets', type: 'UNUSUAL_SPIKE', severity: 'HIGH', date: '2024-01-15' },
    { product: 'PVC Pipes', type: 'ZERO_MOVEMENT', severity: 'MEDIUM', date: '2024-01-14' },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Intelligence Center</h1>

      {/* ARIA Control */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Brain className="w-5 h-5" />
          ARIA - Autonomous Reorder Control
        </h2>
        <div className="flex items-center justify-between p-4 bg-accent rounded-lg">
          <div>
            <p className="font-medium">Auto-Approve Limit</p>
            <p className="text-sm text-muted-foreground">Orders below this amount are auto-approved</p>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-2xl font-bold">₹50,000</span>
            <button 
              onClick={() => runSimulationMutation.mutate()}
              disabled={runSimulationMutation.isPending}
              className="p-2 border border-border rounded hover:bg-background disabled:opacity-50 flex gap-2 items-center"
            >
              {runSimulationMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Settings className="w-4 h-4" />}
              <span>Simulate</span>
            </button>
          </div>
        </div>
      </div>

      {/* Demand Forecasts */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <TrendingUp className="w-5 h-5" />
          Demand Forecasts
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left p-3 text-sm font-medium text-muted-foreground">Product</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">30 Days</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">60 Days</th>
                <th className="text-right p-3 text-sm font-medium text-muted-foreground">90 Days</th>
                <th className="text-center p-3 text-sm font-medium text-muted-foreground">Confidence</th>
              </tr>
            </thead>
            <tbody>
              {forecasts.map((forecast, idx) => (
                <tr key={idx} className="border-b border-border">
                  <td className="p-3 font-medium">{forecast.product}</td>
                  <td className="text-right p-3">{forecast.predicted30}</td>
                  <td className="text-right p-3">{forecast.predicted60}</td>
                  <td className="text-right p-3">{forecast.predicted90}</td>
                  <td className="text-center p-3">
                    <span className="px-2 py-1 rounded-full text-xs bg-green-500 text-white">
                      {(forecast.confidence * 100).toFixed(0)}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Anomalies */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5" />
          Detected Anomalies
        </h2>
        <div className="space-y-3">
          {anomalies.map((anomaly, idx) => (
            <div key={idx} className="flex items-center justify-between p-4 bg-accent rounded-lg">
              <div>
                <p className="font-medium">{anomaly.product}</p>
                <p className="text-sm text-muted-foreground">{anomaly.type}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">{anomaly.date}</span>
                <span className={`px-2 py-1 rounded-full text-xs ${
                  anomaly.severity === 'HIGH' ? 'bg-destructive text-destructive-foreground' : 'bg-yellow-500 text-white'
                }`}>
                  {anomaly.severity}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Supplier Performance */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Star className="w-5 h-5" />
          Supplier Performance
        </h2>
        <div className="space-y-3">
          <div className="flex items-center justify-between p-4 bg-accent rounded-lg">
            <div className="font-medium">Steel Corp</div>
            <div className="flex items-center gap-6">
              <div className="text-center">
                <p className="text-sm text-muted-foreground">Reliability</p>
                <p className="font-semibold">95%</p>
              </div>
              <div className="text-center">
                <p className="text-sm text-muted-foreground">Quality</p>
                <p className="font-semibold">90%</p>
              </div>
              <div className="text-center">
                <p className="text-sm text-muted-foreground">Overall</p>
                <p className="font-bold">92%</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Intelligence
