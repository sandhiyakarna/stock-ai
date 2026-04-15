from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List
import numpy as np
from sklearn.ensemble import IsolationForest

router = APIRouter()

class DailyUsageData(BaseModel):
    productId: str
    dailyUsage: List[float]

class AnomalyDetectionRequest(BaseModel):
    inventoryData: List[DailyUsageData]

class Anomaly(BaseModel):
    productId: str
    type: str
    severity: str
    description: str

class AnomalyDetectionResponse(BaseModel):
    anomalies: List[Anomaly]

@router.post("/detect")
async def detect_anomalies(request: AnomalyDetectionRequest) -> AnomalyDetectionResponse:
    """
    Detect inventory anomalies using IsolationForest
    """
    try:
        anomalies = []
        
        if not request.inventoryData:
            return AnomalyDetectionResponse(anomalies=[])
        
        # Prepare feature vectors
        features = []
        product_ids = []
        
        for item in request.inventoryData:
            if len(item.dailyUsage) < 7:
                continue
            
            usage = np.array(item.dailyUsage)
            features.append([
                np.mean(usage),
                np.std(usage),
                np.max(usage) / (np.mean(usage) + 1e-6),
                np.sum(usage == 0) / len(usage)
            ])
            product_ids.append(item.productId)
        
        if len(features) < 3:
            return AnomalyDetectionResponse(anomalies=[])
        
        features = np.array(features)
        
        # Fit IsolationForest
        clf = IsolationForest(contamination=0.05, random_state=42)
        predictions = clf.fit_predict(features)
        
        # Process anomalies
        for i, (pred, item) in enumerate(zip(predictions, request.inventoryData)):
            if pred == -1:  # Anomaly detected
                feat = features[i]
                mean_usage = feat[0]
                std_usage = feat[1]
                spike_ratio = feat[2]
                zero_ratio = feat[3]
                
                # Classify anomaly type
                if spike_ratio > 3:
                    anomaly_type = "UNUSUAL_SPIKE"
                    severity = "HIGH" if spike_ratio > 5 else "MEDIUM"
                    description = f"Unusual spike in usage detected (ratio: {spike_ratio:.1f})"
                elif zero_ratio > 0.5:
                    anomaly_type = "ZERO_MOVEMENT"
                    severity = "MEDIUM"
                    description = f"Product had zero movement for {zero_ratio * 100:.0f}% of observed period"
                elif std_usage / (mean_usage + 1e-6) > 1:
                    anomaly_type = "ABNORMAL_DROP"
                    severity = "HIGH"
                    description = f"Highly volatile usage pattern detected"
                else:
                    anomaly_type = "PATTERN_ANOMALY"
                    severity = "LOW"
                    description = "Unusual usage pattern detected"
                
                anomalies.append(Anomaly(
                    productId=item.productId,
                    type=anomaly_type,
                    severity=severity,
                    description=description
                ))
        
        return AnomalyDetectionResponse(anomalies=anomalies)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
