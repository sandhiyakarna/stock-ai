"""
NexaTwin Simulation Engine
Digital twin for what-if scenario analysis
"""
from typing import List, Dict, Optional
from datetime import datetime, timedelta


class ScenarioEngine:
    """
    Simulates inventory scenarios without affecting actual data
    """
    
    SCENARIOS = [
        "LARGE_ORDER",
        "SUPPLIER_DELAY",
        "PRODUCTION_INCREASE",
        "DISCONTINUE_PRODUCT"
    ]
    
    def run_simulation(
        self,
        scenario: str,
        params: Dict,
        current_inventory: List[Dict],
        pending_orders: List[Dict]
    ) -> Dict:
        """
        Run a what-if scenario simulation
        
        Args:
            scenario: Type of scenario to simulate
            params: Scenario-specific parameters
            current_inventory: Current stock levels
            pending_orders: Pending incoming orders
            
        Returns:
            Simulation results with projections and recommendations
        """
        if scenario == "LARGE_ORDER":
            return self._simulate_large_order(params, current_inventory, pending_orders)
        elif scenario == "SUPPLIER_DELAY":
            return self._simulate_supplier_delay(params, current_inventory, pending_orders)
        elif scenario == "PRODUCTION_INCREASE":
            return self._simulate_production_increase(params, current_inventory, pending_orders)
        elif scenario == "DISCONTINUE_PRODUCT":
            return self._simulate_discontinue_product(params, current_inventory, pending_orders)
        else:
            return self._default_simulation(current_inventory, pending_orders)
    
    def _simulate_large_order(
        self,
        params: Dict,
        current_inventory: List[Dict],
        pending_orders: List[Dict]
    ) -> Dict:
        """
        Simulate impact of a large customer order
        """
        order_qty_map = params.get("orderQty", {})
        
        projected = []
        critical_products = []
        timeline_impact = {}
        
        for item in current_inventory:
            product_code = item.get("productCode", '')
            current_qty = item.get("quantity", 0)
            safety_stock = item.get("safetyStock", 0)
            daily_usage = item.get("dailyUsage", 1)
            
            # Deduct large order quantity
            order_qty = order_qty_map.get(product_code, 0)
            projected_qty = current_qty - order_qty
            
            days_to_stockout = int(projected_qty / daily_usage) if daily_usage > 0 else None
            shortfall = max(0, -projected_qty)
            
            action = "OK"
            if projected_qty < 0:
                action = "CRITICAL: Insufficient stock"
                critical_products.append(product_code)
                timeline_impact[product_code] = (datetime.now()).isoformat()
            elif projected_qty < safety_stock:
                action = "WARNING: Below safety stock"
                if product_code not in critical_products:
                    critical_products.append(product_code)
            elif days_to_stockout and days_to_stockout < 14:
                action = "URGENT: Stockout imminent"
                critical_products.append(product_code)
            
            projected.append({
                "productCode": product_code,
                "currentQty": current_qty,
                "projectedQty": max(0, projected_qty),
                "daysToStockout": days_to_stockout,
                "shortfallQty": shortfall,
                "actionRequired": action
            })
        
        return {
            "projectedInventory": projected,
            "impactSummary": f"Large order will consume {sum(order_qty_map.values())} units across {len(order_qty_map)} products. {len(critical_products)} products will face stock issues.",
            "criticalProducts": critical_products,
            "recommendedActions": [
                f"Approve emergency purchase orders for {len(critical_products)} critical products",
                "Review customer delivery commitments",
                "Consider partial fulfillment for non-critical items",
                "Expedite incoming shipments if possible"
            ],
            "timelineImpact": timeline_impact,
            "simulationOnly": True
        }
    
    def _simulate_supplier_delay(
        self,
        params: Dict,
        current_inventory: List[Dict],
        pending_orders: List[Dict]
    ) -> Dict:
        """
        Simulate impact of supplier delivery delay
        """
        delay_days = params.get("delayDays", 7)
        
        projected = []
        critical_products = []
        timeline_impact = {}
        
        for item in current_inventory:
            product_code = item.get("productCode", '')
            current_qty = item.get("quantity", 0)
            safety_stock = item.get("safetyStock", 0)
            daily_usage = item.get("dailyUsage", 1)
            
            # Calculate consumption during delay
            consumption = daily_usage * delay_days
            projected_qty = current_qty - consumption
            
            days_to_stockout = int(projected_qty / daily_usage) if daily_usage > 0 else None
            shortfall = max(0, -projected_qty)
            
            action = "OK"
            if projected_qty < 0:
                action = "CRITICAL: Stockout during delay"
                critical_products.append(product_code)
            elif projected_qty < safety_stock:
                action = "WARNING: Will hit safety stock"
                critical_products.append(product_code)
            
            if days_to_stockout is not None and days_to_stockout < 30:
                timeline_impact[product_code] = (datetime.now() + timedelta(days=days_to_stockout)).isoformat()
            
            projected.append({
                "productCode": product_code,
                "currentQty": current_qty,
                "projectedQty": max(0, projected_qty),
                "daysToStockout": days_to_stockout,
                "shortfallQty": shortfall,
                "actionRequired": action
            })
        
        return {
            "projectedInventory": projected,
            "impactSummary": f"Supplier delay of {delay_days} days will impact inventory. {len(critical_products)} products at risk of stockout.",
            "criticalProducts": critical_products,
            "recommendedActions": [
                f"Contact alternate suppliers for {len(critical_products)} critical items",
                "Expedite existing orders where possible",
                f"Consider air freight for urgent items",
                "Increase safety stock buffers for future"
            ],
            "timelineImpact": timeline_impact,
            "simulationOnly": True
        }
    
    def _simulate_production_increase(
        self,
        params: Dict,
        current_inventory: List[Dict],
        pending_orders: List[Dict]
    ) -> Dict:
        """
        Simulate impact of increased production rate
        """
        quantity_factor = params.get("quantityFactor", 1.3)
        
        projected = []
        critical_products = []
        
        for item in current_inventory:
            product_code = item.get("productCode", '')
            current_qty = item.get("quantity", 0)
            safety_stock = item.get("safetyStock", 0)
            base_usage = item.get("dailyUsage", 1)
            
            # Increase consumption rate
            adjusted_usage = base_usage * quantity_factor
            
            # Project 30 days
            projected_qty = current_qty - (adjusted_usage * 30)
            days_to_stockout = int(current_qty / adjusted_usage) if adjusted_usage > 0 else None
            
            shortfall = max(0, -projected_qty)
            
            action = "OK"
            if days_to_stockout and days_to_stockout < 14:
                action = "URGENT: Increase raw material procurement"
                critical_products.append(product_code)
            elif days_to_stockout and days_to_stockout < 30:
                action = "PLANNING: Schedule additional purchases"
            
            projected.append({
                "productCode": product_code,
                "currentQty": current_qty,
                "projectedQty": max(0, projected_qty),
                "daysToStockout": days_to_stockout,
                "shortfallQty": shortfall,
                "actionRequired": action
            })
        
        return {
            "projectedInventory": projected,
            "impactSummary": f"Production increase of {(quantity_factor - 1) * 100:.0f}% will accelerate consumption. {len(critical_products)} products need immediate attention.",
            "criticalProducts": critical_products,
            "recommendedActions": [
                "Increase raw material procurement immediately",
                "Adjust production planning schedules",
                "Review labor capacity for increased output",
                "Expedite pending purchase orders"
            ],
            "timelineImpact": {},
            "simulationOnly": True
        }
    
    def _simulate_discontinue_product(
        self,
        params: Dict,
        current_inventory: List[Dict],
        pending_orders: List[Dict]
    ) -> Dict:
        """
        Simulate impact of discontinuing a product
        """
        product_codes = params.get("productCodes", [])
        
        impacted = []
        for item in current_inventory:
            if item.get("productCode") in product_codes:
                impacted.append({
                    "productCode": item.get("productCode"),
                    "currentStock": item.get("quantity", 0),
                    "action": "Clear remaining stock or return to supplier"
                })
        
        return {
            "projectedInventory": [],
            "impactSummary": f"Discontinuing {len(product_codes)} products. Need to clear {sum(i['currentStock'] for i in impacted)} units of remaining stock.",
            "criticalProducts": product_codes,
            "recommendedActions": [
                "Offer discounts to clear remaining stock",
                "Check if raw materials can be returned to suppliers",
                "Update product catalog and customer communications",
                "Review dependent products in BOM"
            ],
            "timelineImpact": {},
            "discontinuedProducts": impacted,
            "simulationOnly": True
        }
    
    def _default_simulation(
        self,
        current_inventory: List[Dict],
        pending_orders: List[Dict]
    ) -> Dict:
        """Default simulation - just project current state forward"""
        projected = []
        
        for item in current_inventory:
            product_code = item.get("productCode", '')
            current_qty = item.get("quantity", 0)
            daily_usage = item.get("dailyUsage", 1)
            
            days_to_stockout = int(current_qty / daily_usage) if daily_usage > 0 else None
            
            projected.append({
                "productCode": product_code,
                "currentQty": current_qty,
                "projectedQty": current_qty,
                "daysToStockout": days_to_stockout,
                "shortfallQty": 0,
                "actionRequired": "None"
            })
        
        return {
            "projectedInventory": projected,
            "impactSummary": "Current inventory state projected forward 30 days.",
            "criticalProducts": [],
            "recommendedActions": ["Monitor stock levels regularly"],
            "timelineImpact": {},
            "simulationOnly": True
        }


# Singleton instance
engine = ScenarioEngine()
