# NexaStock AI - Intelligent Inventory Management System

A comprehensive AI-powered inventory management system for Indian SMEs, featuring five AI pillars: ARIA (Autonomous Reorder Intelligence Agent), ECHO (Natural Language Assistant), NexaTwin (Digital Twin Simulation), PROOF (Blockchain Audit Trail), and FlowMap (Real-time Inventory Flow).

## Architecture

```
stock-ai/
├── backend/          # Node.js + Fastify + Prisma
├── ai-engine/        # Python FastAPI + ML Models
├── frontend/         # React + Vite + TypeScript + Tailwind
└── shared/           # Shared types and utilities
```

## Prerequisites

- Node.js 18+
- Python 3.10+
- PostgreSQL 14+
- Redis 7+
- npm/yarn

## Setup Instructions

### 1. Database Setup

```bash
# Create PostgreSQL database
createdb nexastock
```

### 2. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
# Edit .env with your database credentials
npx prisma generate
npx prisma db push
npm run seed  # Run seed data script
npm run dev   # Start backend server on port 3000
```

### 3. AI Engine Setup

```bash
cd ai-engine
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your OpenAI API key
uvicorn app.main:app --reload  # Start AI Engine on port 8000
```

### 4. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev  # Start frontend on port 3001
```

### 5. Start Background Workers (in separate terminals)

```bash
# From backend directory
npm run worker:aria     # ARIA reorder worker
npm run worker:proof    # PROOF ledger worker
```

### 6. Start Celery Worker (AI Engine)

```bash
cd ai-engine
celery -A celery_worker worker --loglevel=info
```

## Services

| Service | Port | Description |
|---------|------|-------------|
| Backend API | 3000 | Fastify REST API |
| AI Engine | 8000 | Python FastAPI for ML models |
| Frontend | 3001 | React SPA |
| Redis | 6379 | BullMQ job queue |
| PostgreSQL | 5432 | Primary database |

## Five AI Pillars

### 1. ARIA - Autonomous Reorder Intelligence Agent
- Monitors inventory levels continuously
- Generates reorder suggestions based on AI forecasts
- Auto-approves purchase orders below configured threshold
- Runs every 15 minutes via cron job

### 2. ECHO - Natural Language Assistant
- Voice/text interface for inventory commands
- Understands English and Hinglish
- Integrates with OpenAI GPT-4 for intent parsing
- Routes commands to appropriate backend actions

### 3. NexaTwin - Digital Twin Simulation
- Simulates inventory scenarios (large orders, supplier delays, production changes)
- Projects future inventory states
- Provides actionable recommendations
- Runs on-demand via Intelligence page

### 4. PROOF - Blockchain Audit Trail
- Cryptographically records all inventory mutations
- Merkle tree-based verification
- Immutable ledger stored in database
- Real-time chain integrity verification

### 5. FlowMap - Real-time Inventory Flow
- Visualizes available, committed, and projected stock
- Highlights critical items and stockouts
- Updates in real-time via WebSocket
- Integrated with dashboard

## API Endpoints

### Backend (http://localhost:3000/api/v1)
- `POST /auth/login` - User authentication
- `GET /products` - List all products
- `POST /sales-orders` - Create sales order
- `POST /purchase-orders` - Create purchase order
- `GET /dashboard` - Dashboard summary
- `GET /audit/ledger` - Blockchain ledger
- `POST /simulation/run` - Run NexaTwin simulation
- `POST /echo/parse` - Parse natural language command

### AI Engine (http://localhost:8000)
- `POST /forecast/run` - Generate demand forecast
- `POST /anomaly/detect` - Detect inventory anomalies
- `POST /supplier/score` - Score supplier performance
- `POST /echo/parse` - Parse NLP command

## Database Schema

Key models:
- Users, Products, Suppliers, Customers
- SalesOrders, PurchaseOrders, OrderItems
- WIPBatches (Work In Progress)
- ARIASuggestions, AIForecasts
- LedgerEntries (Blockchain)

## Development

### Running Tests

```bash
# Backend
cd backend
npm test

# AI Engine
cd ai-engine
pytest
```

### Code Style

- Backend: ESLint + Prettier
- Frontend: ESLint + Prettier
- AI Engine: Black + Flake8

## Deployment

### Environment Variables Required

**Backend:**
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - JWT signing secret
- `REDIS_URL` - Redis connection string
- `AI_ENGINE_URL` - AI Engine endpoint

**AI Engine:**
- `OPENAI_API_KEY` - OpenAI API key for GPT-4
- `REDIS_URL` - Redis connection for Celery

**Frontend:**
- `VITE_API_URL` - Backend API endpoint
- `VITE_WS_URL` - WebSocket endpoint

## Troubleshooting

### Prisma Client Not Generated
```bash
cd backend
npx prisma generate
```

### TypeScript Errors in Frontend
```bash
cd frontend
npm install  # Install missing dependencies
```

### Redis Connection Failed
```bash
# Start Redis server
redis-server
```

### BullMQ Workers Not Processing Jobs
```bash
# Ensure Redis is running
# Check worker logs for errors
# Verify queue names match between producer and consumer
```

## License

MIT

## Support

For issues and questions, please create an issue in the repository.
