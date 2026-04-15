"""
Demand Forecasting Model
Implements Prophet + ARIMA hybrid for inventory demand prediction
"""
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import List, Dict, Optional, Tuple
import joblib
import os

try:
    from prophet import Prophet
    PROPHET_AVAILABLE = True
except ImportError:
    PROPHET_AVAILABLE = False

from statsmodels.tsa.arima.model import ARIMA


class DemandForecaster:
    """
    Hybrid demand forecaster using Prophet for trend/seasonality
    with ARIMA fallback for short time series
    """
    
    def __init__(self, model_path: str = None):
        self.model_path = model_path or os.getenv('MODEL_STORAGE_PATH', './models/saved')
        self.prophet_model = None
        self.arima_model = None
        self.model_version = "1.0.0"
        
    def _prepare_data(self, historical_data: List[Dict]) -> pd.DataFrame:
        """Convert historical data to Prophet format"""
        df = pd.DataFrame(historical_data)
        df['ds'] = pd.to_datetime(df['date'])
        df['y'] = df['quantity'].astype(float)
        return df[['ds', 'y']].sort_values('ds')
    
    def fit_prophet(self, df: pd.DataFrame) -> Prophet:
        """Fit Prophet model with seasonality"""
        model = Prophet(
            seasonality_mode='multiplicative',
            yearly_seasonality=True,
            weekly_seasonality=True,
            daily_seasonality=False,
            interval_width=0.95
        )
        
        # Add Indian holiday effects if needed
        # model.add_country_holidays(country_name='IN')
        
        model.fit(df)
        return model
    
    def fit_arima(self, df: pd.DataFrame) -> ARIMA:
        """Fit ARIMA model as fallback"""
        # Use ARIMA(1,1,1) for simplicity
        model = ARIMA(df['y'], order=(1, 1, 1))
        fitted = model.fit()
        return fitted
    
    def forecast(
        self, 
        historical_data: List[Dict], 
        periods: int = 90,
        current_quantity: int = 0
    ) -> Dict:
        """
        Generate demand forecast
        
        Args:
            historical_data: List of {date, quantity, value} dicts
            periods: Number of days to forecast
            current_quantity: Current inventory level
            
        Returns:
            Dictionary with predictions and metadata
        """
        df = self._prepare_data(historical_data)
        
        if len(df) < 14:
            # Use simple moving average for very short series
            avg_daily = df['y'].mean() if len(df) > 0 else 1
            predictions = self._simple_forecast(avg_daily, periods)
            model_used = "SMA_FALLBACK"
            confidence = 0.5
        elif len(df) < 60 or not PROPHET_AVAILABLE:
            # Use ARIMA for medium-length series
            model = self.fit_arima(df)
            forecast_result = model.forecast(steps=periods)
            predictions = forecast_result.tolist()
            model_used = "ARIMA"
            confidence = 0.7
        else:
            # Use Prophet for long series with seasonality
            model = self.fit_prophet(df)
            future = model.make_future_dataframe(periods=periods)
            forecast = model.predict(future)
            
            # Get last 'periods' predictions
            predictions = forecast['yhat'].tail(periods).tolist()
            model_used = "PROPHET"
            confidence = 0.85
        
        # Calculate aggregate predictions
        pred_30 = sum(predictions[:30]) if len(predictions) >= 30 else sum(predictions)
        pred_60 = sum(predictions[:60]) if len(predictions) >= 60 else sum(predictions)
        pred_90 = sum(predictions)
        
        # Calculate stockout date
        daily_rate = pred_30 / 30 if pred_30 > 0 else 1
        days_to_stockout = current_quantity / daily_rate if daily_rate > 0 else float('inf')
        
        if days_to_stockout < 365:
            stockout_date = datetime.now() + timedelta(days=int(days_to_stockout))
            stockout_date_str = stockout_date.isoformat()
        else:
            stockout_date_str = None
        
        # Calculate safety stock and reorder point
        avg_lead_time = 7  # Default 7 days
        safety_stock = int(1.5 * daily_rate * avg_lead_time)
        reorder_point = int(daily_rate * avg_lead_time + safety_stock)
        
        return {
            "predicted30": max(0, int(pred_30)),
            "predicted60": max(0, int(pred_60)),
            "predicted90": max(0, int(pred_90)),
            "confidence": confidence,
            "stockoutDate": stockout_date_str,
            "modelVersion": f"{model_used}_{self.model_version}",
            "safetyStock": max(0, safety_stock),
            "reorderPoint": max(0, reorder_point),
            "dailyRate": round(daily_rate, 2),
            "predictions": predictions[:30]  # Return first 30 days for charting
        }
    
    def _simple_forecast(self, avg_daily: float, periods: int) -> List[float]:
        """Simple forecast with slight trend"""
        trend = 0.02  # 2% daily growth assumption
        return [avg_daily * (1 + trend * i) for i in range(periods)]
    
    def save_model(self, product_id: str):
        """Save trained model to disk"""
        if not os.path.exists(self.model_path):
            os.makedirs(self.model_path)
        
        if self.prophet_model:
            model_file = os.path.join(self.model_path, f"prophet_{product_id}.pkl")
            joblib.dump(self.prophet_model, model_file)
    
    def load_model(self, product_id: str) -> Optional[Prophet]:
        """Load trained model from disk"""
        model_file = os.path.join(self.model_path, f"prophet_{product_id}.pkl")
        if os.path.exists(model_file):
            return joblib.load(model_file)
        return None


# Singleton instance
forecaster = DemandForecaster()
