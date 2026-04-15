import { useEffect, useRef, useState, useCallback } from 'react'

export type WebSocketEventType = 
  | 'inventory.updated'
  | 'order.status.changed'
  | 'aria.alert'
  | 'anomaly.detected'
  | 'stockout.warning'
  | 'wip.started'
  | 'wip.completed'
  | 'notification'
  | 'connected'
  | 'disconnected'

export interface WebSocketMessage {
  type: WebSocketEventType
  data: any
  timestamp: string
}

interface UseWebSocketOptions {
  url: string
  onMessage?: (message: WebSocketMessage) => void
  onConnect?: () => void
  onDisconnect?: () => void
  reconnectAttempts?: number
  reconnectDelay?: number
}

export function useWebSocket({
  url,
  onMessage,
  onConnect,
  onDisconnect,
  reconnectAttempts = 5,
  reconnectDelay = 3000
}: UseWebSocketOptions) {
  const [isConnected, setIsConnected] = useState(false)
  const [lastMessage, setLastMessage] = useState<WebSocketMessage | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectCountRef = useRef(0)
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null)

  const connect = useCallback(() => {
    try {
      // Get JWT token from localStorage
      const token = localStorage.getItem('access_token')
      
      // Create WebSocket with auth token in query param
      const wsUrl = token ? `${url}?token=${token}` : url
      const ws = new WebSocket(wsUrl)

      ws.onopen = () => {
        console.log('[WebSocket] Connected')
        setIsConnected(true)
        reconnectCountRef.current = 0
        
        // Send auth message
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }))
        }
        
        onConnect?.()
      }

      ws.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data)
          setLastMessage(message)
          onMessage?.(message)
        } catch (error) {
          console.error('[WebSocket] Error parsing message:', error)
        }
      }

      ws.onclose = () => {
        console.log('[WebSocket] Disconnected')
        setIsConnected(false)
        onDisconnect?.()

        // Attempt reconnection
        if (reconnectCountRef.current < reconnectAttempts) {
          reconnectCountRef.current++
          console.log(`[WebSocket] Reconnecting... (${reconnectCountRef.current}/${reconnectAttempts})`)
          reconnectTimerRef.current = setTimeout(() => {
            connect()
          }, reconnectDelay * reconnectCountRef.current) // Exponential backoff
        }
      }

      ws.onerror = (error) => {
        console.error('[WebSocket] Error:', error)
      }

      wsRef.current = ws
    } catch (error) {
      console.error('[WebSocket] Connection error:', error)
    }
  }, [url, onMessage, onConnect, onDisconnect, reconnectAttempts, reconnectDelay])

  const disconnect = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
    }
    wsRef.current?.close()
  }, [])

  const sendMessage = useCallback((type: WebSocketEventType, data?: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, data, timestamp: new Date().toISOString() }))
    } else {
      console.warn('[WebSocket] Cannot send message - not connected')
    }
  }, [])

  useEffect(() => {
    connect()
    return () => disconnect()
  }, [connect, disconnect])

  return {
    isConnected,
    lastMessage,
    sendMessage,
    connect,
    disconnect
  }
}

// Hook for specific event types with toast notifications
export function useWebSocketNotifications(url: string) {
  const [notifications, setNotifications] = useState<WebSocketMessage[]>([])

  const handleMessage = useCallback((message: WebSocketMessage) => {
    setNotifications(prev => [message, ...prev].slice(0, 50)) // Keep last 50

    // Show toast for important events
    switch (message.type) {
      case 'aria.alert':
        if (message.data?.type === 'AUTO_EXECUTED') {
          console.log('🤖 ARIA auto-executed reorder:', message.data)
        } else {
          console.log('⚠️ ARIA approval needed:', message.data)
        }
        break
      case 'anomaly.detected':
        console.log('🔍 Anomaly detected:', message.data)
        break
      case 'stockout.warning':
        console.log('⚡ Stockout warning:', message.data)
        break
      case 'inventory.updated':
        // Silent update - no toast needed
        break
    }
  }, [])

  const ws = useWebSocket({
    url,
    onMessage: handleMessage
  })

  return {
    ...ws,
    notifications,
    clearNotifications: () => setNotifications([])
  }
}
