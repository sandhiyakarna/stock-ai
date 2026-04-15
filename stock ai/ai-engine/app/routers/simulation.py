from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional, Dict
from datetime import datetime, timedelta

router = APIRouter()

class InventoryItem(BaseModel):
    productCode: str
    quantity: int
    safetyStock: int
    dailyUsage: float

class PendingOrder(BaseModel):
    productCode: str
    qty: int
    expectedDate: str

class SimulationRequest(BaseModel):
    scenario: str  # LARGE_ORDER, SUPPLIER_DELAY, PRODUCTION_INCREASE, DISCONTINUE_PRODUCT
    params: Dict
    currentInventory: List[InventoryItem]
    pendingOrders: List[PendingOrder]

class ProjectedInventory(BaseModel):
    productCode: str
    currentQty: int
    projectedQty: int
    daysToStockout: Optional[int]
    shortfallQty: int
    actionRequired: str

class SimulationResponse(BaseModel):
    projectedInventory: List[ProjectedInventory]
    impactSummary: str
    criticalProducts: List[str]
    recommendedActions: List[str]
    timelineImpact: Dict[str, str]

@router.post("/run")
async def run_simulation(request: SimulationRequest) -> SimulationResponse:
    """
    Run NexaTwin simulation scenarios
    Returns projected inventory state without saving to database
    """
    try:
        # Create inventory map
        inventory_map = {item.productCode: item for item in request.currentInventory}
        
        projected = []
        critical_products = []
        recommended_actions = []
        timeline_impact = {}
        
        # Apply scenario logic
        if request.scenario == "LARGE_ORDER":
            # Add large order to committed stock
            order_qty_map = request.params.get("orderQty", {})
            for product_code, qty in order_qty_map.items():
                if product_code in inventory_map:
                    item = inventory_map[product_code]
                    projected_qty = item.quantity - qty
                    days_to_stockout = int(projected_qty / item.dailyUsage) if item.dailyUsage > 0 else None
                    
                    projected.append(ProjectedInventory(
                        productCode=product_code,
                        currentQty=item.quantity,
                        projectedQty=max(0, projected_qty),
                        daysToStockout=days_to_stockout,
                        shortfallQty=max(0, -projected_qty),
                        actionRequired="Reorder immediately" if projected_qty < 0 else "Monitor"
                    ))
                    
                    if days_to_stockout and days_to_stockout < 14:
                        critical_products.append(product_code)
            
            recommended_actions = [
                "Approve emergency purchase orders for critical products",
                "Review customer delivery timelines",
                "Consider partial fulfillment for non-critical items"
            ]
            impact_summary = f"Large order will consume significant inventory. {len(critical_products)} products may stockout within 14 days."
        
        elif request.scenario == "SUPPLIER_DELAY":
            # Shift expected receipt dates
            delay_days = request.params.get("delayDays", 7)
            
            for item in request.currentInventory:
                daily_usage = item.dailyUsage
                consumption_during_delay = daily_usage * delay_days
                projected_qty = item.quantity - consumption_during_delay
                days_to_stockout = int(projected_qty / daily_usage) if daily_usage > 0 else None
                
                projected.append(ProjectedInventory(
                    productCode=item.productCode,
                    currentQty=item.quantity,
                    projectedQty=max(0, projected_qty),
                    daysToStockout=days_to_stockout,
                    shortfallQty=max(0, -projected_qty),
                    actionRequired="Find alternate supplier" if projected_qty < item.safetyStock else "Monitor"
                ))
                
                if days_to_stockout and days_to_stockout < 14:
                    critical_products.append(item.productCode)
                    timeline_impact[item.productCode] = (datetime.now() + timedelta(days=days_to_stockout)).isoformat()
            
            recommended_actions = [
                f"Contact alternate suppliers for {len(critical_products)} critical items",
                "Expedite existing orders where possible",
                "Consider safety stock buffer increase"
            ]
            impact_summary = f"Supplier delay of {delay_days} days will impact inventory levels. {len(critical_products)} products at risk."
        
        elif request.scenario == "PRODUCTION_INCREASE":
            # Increase daily usage rate
            quantity_factor = request.params.get("quantityFactor", 1.3)
            
            for item in request.currentInventory:
                adjusted_daily_usage = item.dailyUsage * quantity_factor
                # Project 30 days out
                projected_qty = item.quantity - (adjusted_daily_usage * 30)
                days_to_stockout = int(item.quantity / adjusted_daily_usage) if adjusted_daily_usage > 0 else None
                
                projected.append(ProjectedInventory(
                    productCode=item.productCode,
                    currentQty=item.quantity,
                    projectedQty=max(0, projected_qty),
                    daysToStockout=days_to_stockout,
                    shortfallQty=max(0, -projected_qty),
                    actionRequired="Increase production schedule" if days_to_stockout and days_to_stockout < 30 else "No action"
                ))
                
                if days_to_stockout and days_to_stockout < 30:
                    critical_products.append(item.productCode)
            
            recommended_actions = [
                "Increase raw material procurement",
                "Adjust production planning schedules",
                "Review labor capacity for increased output"
            ]
            impact_summary = f"Production increase of {(quantity_factor - 1) * 100:.0f}% will accelerate consumption. {len(critical_products)} products affected."
        
        else:
            # Default: just project current state
            for item in request.currentInventory:
                days_to_stockout = int(item.quantity / item.dailyUsage) if item.dailyUsage > 0 else None
                projected.append(ProjectedInventory(
                    productCode=item.productCode,
                    currentQty=item.quantity,
                    projectedQty=item.quantity,
                    daysToStockout=days_to_stockout,
                    shortfallQty=0,
                    actionRequired="None"
                ))
            
            impact_summary = "Current inventory state projected forward."
        
        return SimulationResponse(
            projectedInventory=projected,
            impactSummary=impact_summary,
            criticalProducts=critical_products,
            recommendedActions=recommended_actions,
            timelineImpact=timeline_impact
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
