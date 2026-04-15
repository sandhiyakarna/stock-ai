"""
Anomaly Detection Model
Uses IsolationForest for detecting unusual inventory patterns
"""
import numpy as np
import pandas as pd
from typing import List, Dict, Optional
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
import joblib
import os


class AnomalyDetector:
    """
    Inventory anomaly detection using IsolationForest
    Detects: unusual spikes, abnormal drops, zero movement, price outliers
    """
    
    CONTAMINATION = 0.05  # Expected 5% of data to be anomalies
    
    def __init__(self, model_path: str = None):
        self.model_path = model_path or os.getenv('MODEL_STORAGE_PATH', './models/saved')
        self.model = None
        self.scaler = StandardScaler()
        self.feature_names = [
            'mean_usage',
            'std_usage', 
            'max_spike_ratio',
            'zero_days_ratio',
            'volatility',
            'trend_direction'
        ]
    
    def _extract_features(self, daily_usage: List[float]) -> np.ndarray:
        """
        Extract features from daily usage data
        
        Features:
        - mean_usage: Average daily usage
        - std_usage: Standard deviation
        - max_spike_ratio: Max usage relative to mean
        - zero_days_ratio: Percentage of days with zero usage
        - volatility: Coefficient of variation
        - trend_direction: Slope of linear trend
        """
        usage = np.array(daily_usage)
        n = len(usage)
        
        if n == 0:
            return np.zeros(len(self.feature_names))
        
        mean_usage = np.mean(usage)
        std_usage = np.std(usage)
        max_spike_ratio = np.max(usage) / (mean_usage + 1e-6)
        zero_days_ratio = np.sum(usage == 0) / n
        volatility = std_usage / (mean_usage + 1e-6)
        
        # Simple trend calculation (difference between first and second half)
        mid = n // 2
        trend_direction = np.mean(usage[mid:]) - np.mean(usage[:mid]) if mid > 0 else 0
        
        features = [
            mean_usage,
            std_usage,
            max_spike_ratio,
            zero_days_ratio,
            volatility,
            trend_direction
        ]
        
        return np.array(features)
    
    def fit(self, inventory_data: List[Dict]):
        """
        Fit anomaly detection model on historical data
        
        Args:
            inventory_data: List of {productId, dailyUsage: [float]} dicts
        """
        features_list = []
        
        for item in inventory_data:
            if len(item.get('dailyUsage', [])) >= 7:  # Need at least 7 days
                features = self._extract_features(item['dailyUsage'])
                features_list.append(features)
        
        if len(features_list) < 3:
            raise ValueError("Need at least 3 products with 7+ days of data")
        
        X = np.array(features_list)
        X_scaled = self.scaler.fit_transform(X)
        
        self.model = IsolationForest(
            contamination=self.CONTAMINATION,
            random_state=42,
            n_estimators=100
        )
        self.model.fit(X_scaled)
    
    def detect(self, inventory_data: List[Dict]) -> List[Dict]:
        """
        Detect anomalies in inventory data
        
        Args:
            inventory_data: List of {productId, dailyUsage: [float]} dicts
            
        Returns:
            List of anomaly dicts with type, severity, description
        """
        if not inventory_data:
            return []
        
        # Fit model if not already fitted
        if self.model is None:
            try:
                self.fit(inventory_data)
            except ValueError:
                return []  # Not enough data
        
        anomalies = []
        
        for item in inventory_data:
            daily_usage = item.get('dailyUsage', [])
            if len(daily_usage) < 7:
                continue
            
            features = self._extract_features(daily_usage)
            X_scaled = self.scaler.transform(features.reshape(1, -1))
            
            # Predict: -1 for anomaly, 1 for normal
            prediction = self.model.predict(X_scaled)[0]
            
            if prediction == -1:  # Anomaly detected
                anomaly_info = self._classify_anomaly(item['productId'], daily_usage, features)
                if anomaly_info:
                    anomalies.append(anomaly_info)
        
        return anomalies
    
    def _classify_anomaly(
        self, 
        product_id: str, 
        daily_usage: List[float],
        features: np.ndarray
    ) -> Optional[Dict]:
        """
        Classify the type of anomaly based on features
        """
        mean_usage = features[0]
        std_usage = features[1]
        max_spike_ratio = features[2]
        zero_days_ratio = features[3]
        volatility = features[4]
        trend_direction = features[5]
        
        # Determine anomaly type
        if max_spike_ratio > 5:
            anomaly_type = "UNUSUAL_SPIKE"
            severity = "HIGH" if max_spike_ratio > 8 else "MEDIUM"
            description = f"Unusual spike detected (ratio: {max_spike_ratio:.1f}x average)"
        
        elif zero_days_ratio > 0.5:
            anomaly_type = "ZERO_MOVEMENT"
            severity = "MEDIUM" if zero_days_ratio < 0.8 else "HIGH"
            description = f"No movement for {zero_days_ratio * 100:.0f}% of observed period"
        
        elif volatility > 2 and mean_usage > 0:
            anomaly_type = "ABNORMAL_DROP"
            severity = "HIGH"
            description = f"Highly volatile usage pattern (CV: {volatility:.1f})"
        
        elif trend_direction < -mean_usage * 0.5:
            anomaly_type = "DECLINING_TREND"
            severity = "MEDIUM"
            description = "Significant declining usage trend detected"
        
        elif trend_direction > mean_usage * 2:
            anomaly_type = "RAPID_GROWTH"
            severity = "MEDIUM"
            description = "Unusual rapid growth in usage"
        
        else:
            anomaly_type = "PATTERN_ANOMALY"
            severity = "LOW"
            description = "Unusual usage pattern detected"
        
        return {
            "productId": product_id,
            "type": anomaly_type,
            "severity": severity,
            "description": description,
            "meanUsage": round(mean_usage, 2),
            "volatility": round(volatility, 2),
            "detectedAt": pd.Timestamp.now().isoformat()
        }
    
    def save_model(self):
        """Save model to disk"""
        if not os.path.exists(self.model_path):
            os.makedirs(self.model_path)
        
        model_file = os.path.join(self.model_path, "anomaly_detector.pkl")
        joblib.dump({
            'model': self.model,
            'scaler': self.scaler
        }, model_file)
    
    def load_model(self) -> bool:
        """Load model from disk"""
        model_file = os.path.join(self.model_path, "anomaly_detector.pkl")
        if os.path.exists(model_file):
            data = joblib.load(model_file)
            self.model = data['model']
            self.scaler = data['scaler']
            return True
        return False


# Singleton instance
detector = AnomalyDetector()
