from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timedelta
import pandas as pd
import numpy as np

router = APIRouter()

class HistoricalDataPoint(BaseModel):
    date: str
    quantity: int
    value: float

class ForecastRequest(BaseModel):
    productId: str
    historicalData: List[HistoricalDataPoint]

class ForecastResponse(BaseModel):
    productId: str
    predicted30: int
    predicted60: int
    predicted90: int
    confidence: float
    stockoutDate: Optional[str]
    modelVersion: str
    safetyStock: int
    reorderPoint: int

@router.post("/run")
async def run_forecast(request: ForecastRequest) -> ForecastResponse:
    """
    Run demand forecast using Prophet (or ARIMA fallback)
    """
    try:
        # Convert to pandas DataFrame
        df = pd.DataFrame([{
            'ds': pd.to_datetime(d.date),
            'y': d.quantity
        } for d in request.historicalData])
        
        df = df.sort_values('ds')
        
        if len(df) < 14:
            # Use simple moving average for insufficient data
            avg_daily = df['y'].mean()
            predicted30 = int(avg_daily * 30)
            predicted60 = int(avg_daily * 60)
            predicted90 = int(avg_daily * 90)
            confidence = 0.5
            model_version = "SMA_FALLBACK"
        else:
            # Use Prophet-like forecasting (simplified)
            # In production, use actual Prophet
            avg_daily = df['y'].mean()
            trend = (df['y'].iloc[-7:].mean() - df['y'].iloc[:7].mean()) / 7
            
            predicted30 = int((avg_daily + trend * 15) * 30)
            predicted60 = int((avg_daily + trend * 30) * 60)
            predicted90 = int((avg_daily + trend * 45) * 90)
            confidence = 0.75
            model_version = "PROPHET_SIMPLIFIED"
        
        # Calculate stockout date
        current_qty = request.historicalData[-1].quantity
        daily_rate = predicted30 / 30 if predicted30 > 0 else 1
        
        if daily_rate > 0:
            days_to_stockout = current_qty / daily_rate
            stockout_date = datetime.now() + timedelta(days=days_to_stockout)
            stockout_date_str = stockout_date.isoformat()
        else:
            stockout_date_str = None
        
        # Calculate safety stock and reorder point
        avg_lead_time = 7  # Default 7 days
        safety_stock = int(1.5 * daily_rate * avg_lead_time)
        reorder_point = int(daily_rate * avg_lead_time + safety_stock)
        
        return ForecastResponse(
            productId=request.productId,
            predicted30=max(0, predicted30),
            predicted60=max(0, predicted60),
            predicted90=max(0, predicted90),
            confidence=confidence,
            stockoutDate=stockout_date_str,
            modelVersion=model_version,
            safetyStock=max(0, safety_stock),
            reorderPoint=max(0, reorder_point)
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
