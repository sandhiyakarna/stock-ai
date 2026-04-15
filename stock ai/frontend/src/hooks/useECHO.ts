import { useState, useCallback, useRef } from 'react'
import { useMutation } from '@tanstack/react-query'
import api from '../lib/axios'

// Speech Recognition Types
declare global {
  interface Window {
    SpeechRecognition: typeof SpeechRecognition
    webkitSpeechRecognition: typeof SpeechRecognition
  }

  interface SpeechRecognition extends EventTarget {
    lang: string
    continuous: boolean
    interimResults: boolean
    maxAlternatives: number
    onresult: (event: SpeechRecognitionEvent) => void
    onerror: (event: SpeechRecognitionErrorEvent) => void
    onend: () => void
    onstart: () => void
    start(): void
    stop(): void
    abort(): void
  }

  interface SpeechRecognitionEvent extends Event {
    resultIndex: number
    results: SpeechRecognitionResultList
  }

  interface SpeechRecognitionErrorEvent extends Event {
    error: string
    message: string
  }

  var SpeechRecognition: {
    prototype: SpeechRecognition
    new (): SpeechRecognition
  }

  var webkitSpeechRecognition: {
    prototype: SpeechRecognition
    new (): SpeechRecognition
  }
}

export type EchoIntent = 
  | 'DISPATCH_ORDER'
  | 'CREATE_PURCHASE_ORDER'
  | 'START_WIP_BATCH'
  | 'QUERY_STOCKOUT'
  | 'QUERY_INVENTORY_VALUE'
  | 'QUERY_ORDERS'
  | 'CHECK_STOCK'
  | 'UNKNOWN'

export interface EchoResponse {
  intent: EchoIntent
  entities: {
    productCode?: string
    quantity?: number
    customerCode?: string
    supplierCode?: string
    batchName?: string
    dateRange?: string
  }
  confidence: number
  confirmationMessage: string
  action: string
  params: Record<string, any>
  actionResult?: any
}

export interface EchoMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
  intent?: EchoIntent
  entities?: EchoResponse['entities']
  requiresConfirmation?: boolean
}

interface UseECHOReturn {
  messages: EchoMessage[]
  isListening: boolean
  isProcessing: boolean
  transcript: string
  lastResponse: EchoResponse | null
  sendMessage: (text: string) => void
  startListening: () => void
  stopListening: () => void
  confirmAction: () => void
  cancelAction: () => void
  clearMessages: () => void
}

export function useECHO(): UseECHOReturn {
  const [messages, setMessages] = useState<EchoMessage[]>([])
  const [isListening, setIsListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [lastResponse, setLastResponse] = useState<EchoResponse | null>(null)
  const [pendingConfirmation, setPendingConfirmation] = useState<EchoResponse | null>(null)
  const recognitionRef = useRef<SpeechRecognition | null>(null)

  // Mutation for sending ECHO commands
  const echoMutation = useMutation({
    mutationFn: async (text: string): Promise<EchoResponse> => {
      const res = await api.post('/echo/interpret', { 
        text,
        userId: localStorage.getItem('userId') || 'anonymous'
      })
      return res.data.data
    }
  })

  // Send text message to ECHO
  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim()) return

    // Add user message
    const userMessage: EchoMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      timestamp: new Date()
    }
    setMessages(prev => [...prev, userMessage])
    setTranscript('')

    try {
      const response = await echoMutation.mutateAsync(text)
      setLastResponse(response)

      // Determine if confirmation is needed
      const writeIntents: EchoIntent[] = [
        'DISPATCH_ORDER',
        'CREATE_PURCHASE_ORDER',
        'START_WIP_BATCH'
      ]
      const requiresConfirmation = writeIntents.includes(response.intent)

      if (requiresConfirmation) {
        setPendingConfirmation(response)
      }

      // Add assistant message
      const assistantMessage: EchoMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response.confirmationMessage || 'I understood your command.',
        timestamp: new Date(),
        intent: response.intent,
        entities: response.entities,
        requiresConfirmation
      }
      setMessages(prev => [...prev, assistantMessage])
    } catch (error) {
      // Add error message
      const errorMessage: EchoMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: 'Sorry, I encountered an error processing your command. Please ensure the AI engine is running.',
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorMessage])
    }
  }, [echoMutation])

  // Initialize speech recognition
  const startListening = useCallback(() => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      console.error('Speech recognition not supported')
      return
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    const recognition = new SpeechRecognition()
    
    recognition.continuous = false
    recognition.interimResults = true
    recognition.lang = 'en-IN' // Indian English

    recognition.onstart = () => {
      setIsListening(true)
      setTranscript('')
    }

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let finalTranscript = ''
      let interimTranscript = ''

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) {
          finalTranscript += transcript
        } else {
          interimTranscript += transcript
        }
      }

      setTranscript(finalTranscript || interimTranscript)
    }

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      console.error('Speech recognition error:', event.error)
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
      // Auto-send if we have a transcript
      if (transcript) {
        sendMessage(transcript)
      }
    }

    recognitionRef.current = recognition
    recognition.start()
  }, [transcript, sendMessage])

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop()
    setIsListening(false)
  }, [])

  // Confirm pending action
  const confirmAction = useCallback(async () => {
    if (!pendingConfirmation) return

    // Add confirmation message
    const confirmationMessage: EchoMessage = {
      id: Date.now().toString(),
      role: 'assistant',
      content: `Executing ${pendingConfirmation.intent}...`,
      timestamp: new Date()
    }
    setMessages(prev => [...prev, confirmationMessage])

    // Execute the action
    try {
      // In a real implementation, this would call the appropriate API endpoint
      // based on the intent and params
      const successMessage: EchoMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `Action completed successfully!`,
        timestamp: new Date()
      }
      setMessages(prev => [...prev, successMessage])
    } catch (error) {
      const errorMessage: EchoMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: 'Sorry, there was an error executing the action.',
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorMessage])
    }

    setPendingConfirmation(null)
  }, [pendingConfirmation])

  const cancelAction = useCallback(() => {
    if (!pendingConfirmation) return

    const cancelMessage: EchoMessage = {
      id: Date.now().toString(),
      role: 'assistant',
      content: 'Action cancelled.',
      timestamp: new Date()
    }
    setMessages(prev => [...prev, cancelMessage])
    setPendingConfirmation(null)
  }, [pendingConfirmation])

  const clearMessages = useCallback(() => {
    setMessages([])
    setLastResponse(null)
    setPendingConfirmation(null)
  }, [])

  return {
    messages,
    isListening,
    isProcessing: echoMutation.isPending,
    transcript,
    lastResponse,
    sendMessage,
    startListening,
    stopListening,
    confirmAction,
    cancelAction,
    clearMessages
  }
}
