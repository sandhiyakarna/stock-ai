import { useState, useRef, useEffect } from 'react'
import { Mic, X, Send, Loader2 } from 'lucide-react'
import { useECHO } from '../../hooks/useECHO'
import { Button } from '../ui/button'

export function EchoButton() {
  const [isOpen, setIsOpen] = useState(false)
  const [inputText, setInputText] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  
  const {
    messages,
    isListening,
    isProcessing,
    transcript,
    sendMessage,
    startListening,
    stopListening,
    confirmAction,
    cancelAction,
    clearMessages
  } = useECHO()

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isProcessing])

  const handleSubmit = () => {
    if (!inputText.trim()) return
    sendMessage(inputText)
    setInputText('')
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const toggleListening = () => {
    if (isListening) {
      stopListening()
    } else {
      startListening()
    }
  }

  return (
    <>
      {/* Floating ECHO Button */}
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 transition-all hover:scale-110 z-40 flex items-center justify-center"
        aria-label="Open ECHO Assistant"
      >
        <Mic className="w-6 h-6" />
      </button>

      {/* ECHO Chat Panel */}
      {isOpen && (
        <div className="fixed bottom-24 right-6 w-96 bg-card border border-border shadow-2xl rounded-xl z-50 flex flex-col overflow-hidden animate-in slide-in-from-bottom-10 fade-in duration-300">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border bg-gradient-to-r from-primary to-purple-600 text-primary-foreground">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                <Mic className="w-4 h-4" />
              </div>
              <div>
                <span className="font-semibold block">ECHO Assistant</span>
                <span className="text-xs text-white/80">AI-Powered Inventory Control</span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button 
                onClick={clearMessages}
                className="p-2 hover:bg-white/20 rounded-lg transition-colors text-xs"
                title="Clear chat"
              >
                Clear
              </button>
              <button 
                onClick={() => setIsOpen(false)}
                className="p-2 hover:bg-white/20 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="h-80 overflow-y-auto p-4 space-y-4 bg-muted/30">
            {messages.length === 0 ? (
              <div className="text-center text-muted-foreground py-8">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
                  <Mic className="w-8 h-8 text-primary" />
                </div>
                <p className="text-sm font-medium mb-2">How can I help you today?</p>
                <p className="text-xs text-muted-foreground">Try saying:</p>
                <ul className="text-xs text-muted-foreground mt-2 space-y-1">
                  <li>"Show inventory value"</li>
                  <li>"Check stock for PROD-001"</li>
                  <li>"Create purchase order"</li>
                  <li>"Dispatch order SO-001"</li>
                </ul>
              </div>
            ) : (
              messages.map((msg, index) => (
                <div 
                  key={index}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div 
                    className={`max-w-[85%] rounded-lg p-3 text-sm ${
                      msg.role === 'user' 
                        ? 'bg-primary text-primary-foreground rounded-br-none' 
                        : 'bg-card border border-border rounded-bl-none'
                    }`}
                  >
                    <p>{msg.content}</p>
                    
                    {/* Confirmation Buttons for actions requiring approval */}
                    {msg.requiresConfirmation && index === messages.length - 1 && msg.role === 'assistant' && (
                      <div className="flex gap-2 mt-3 pt-2 border-t border-border/50">
                        <Button 
                          size="sm" 
                          variant="default"
                          onClick={confirmAction}
                          className="text-xs h-7"
                        >
                          Confirm
                        </Button>
                        <Button 
                          size="sm" 
                          variant="outline"
                          onClick={cancelAction}
                          className="text-xs h-7"
                        >
                          Cancel
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            
            {isProcessing && (
              <div className="flex justify-start">
                <div className="bg-card border border-border rounded-lg p-3 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  <span className="text-sm text-muted-foreground">Processing...</span>
                </div>
              </div>
            )}
            
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="p-4 border-t border-border bg-card">
            <div className="flex gap-2">
              <button
                onClick={toggleListening}
                className={`p-2 rounded-lg transition-colors ${
                  isListening 
                    ? 'bg-red-500 text-white animate-pulse' 
                    : 'bg-muted hover:bg-muted/80'
                }`}
                title={isListening ? 'Stop listening' : 'Start voice input'}
              >
                <Mic className="w-4 h-4" />
              </button>
              
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={isListening ? 'Listening...' : 'Type a command...'}
                className="flex-1 px-3 py-2 border border-border rounded-lg bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                disabled={isProcessing}
              />
              
              <button
                onClick={handleSubmit}
                disabled={!inputText.trim() || isProcessing}
                className="p-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            
            {/* Listening indicator */}
            {isListening && (
              <div className="mt-2 flex items-center gap-2 text-sm text-primary">
                <div className="flex gap-1">
                  <span className="w-1 h-4 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1 h-4 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1 h-4 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
                <span>Listening... {transcript && `"${transcript}"`}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
