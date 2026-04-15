from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import forecast, echo, simulation, anomaly, supplier

app = FastAPI(
    title="NexaStock AI Engine",
    description="AI-powered inventory intelligence microservice",
    version="1.0.0"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3001", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(forecast.router, prefix="/forecast", tags=["forecast"])
app.include_router(echo.router, prefix="/echo", tags=["echo"])
app.include_router(simulation.router, prefix="/simulation", tags=["simulation"])
app.include_router(anomaly.router, prefix="/anomaly", tags=["anomaly"])
app.include_router(supplier.router, prefix="/supplier", tags=["supplier"])

@app.get("/")
async def root():
    return {
        "status": "ok",
        "version": "1.0.0",
        "service": "NexaStock AI Engine"
    }

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
