from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List

router = APIRouter()

class PurchaseOrderItem(BaseModel):
    expectedDate: str
    actualDate: str
    items: List[dict]

class SupplierScoringRequest(BaseModel):
    supplierId: str
    completedPOs: List[PurchaseOrderItem]

class SupplierScoringResponse(BaseModel):
    reliabilityScore: float
    qualityScore: float
    priceScore: float
    overallScore: float

@router.post("/score")
async def score_supplier(request: SupplierScoringRequest) -> SupplierScoringResponse:
    """
    Calculate supplier performance scores
    """
    try:
        if not request.completedPOs:
            return SupplierScoringResponse(
                reliabilityScore=0.8,
                qualityScore=0.8,
                priceScore=0.8,
                overallScore=0.8
            )
        
        # Calculate reliability score (based on delivery timeliness)
        total_delay_days = 0
        for po in request.completedPOs:
            expected = po.expectedDate
            actual = po.actualDate
            # Simplified - in production parse dates properly
            delay = 0  # Would calculate actual delay
            total_delay_days += delay
        
        avg_delay = total_delay_days / len(request.completedPOs)
        reliability_score = max(0, 1 - (avg_delay / 30))
        
        # Quality score (simplified - would use actual complaint data)
        quality_score = 0.85  # Default for no complaints
        
        # Price score (simplified)
        price_score = 0.8
        
        # Overall score (weighted)
        overall_score = (
            0.4 * reliability_score +
            0.4 * quality_score +
            0.2 * price_score
        )
        
        return SupplierScoringResponse(
            reliabilityScore=round(reliability_score, 2),
            qualityScore=round(quality_score, 2),
            priceScore=round(price_score, 2),
            overallScore=round(overall_score, 2)
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
