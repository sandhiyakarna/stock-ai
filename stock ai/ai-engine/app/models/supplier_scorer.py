"""
Supplier Scoring Model
Multi-criteria scoring for supplier performance
"""
from typing import List, Dict, Optional
from datetime import datetime, timedelta


class SupplierScorer:
    """
    Calculates supplier performance scores based on:
    - Reliability (on-time delivery)
    - Quality (defect/complaint rate)
    - Price competitiveness
    """
    
    def __init__(self):
        self.weights = {
            'reliability': 0.4,
            'quality': 0.4,
            'price': 0.2
        }
    
    def calculate_reliability(
        self, 
        completed_pos: List[Dict]
    ) -> float:
        """
        Calculate reliability score (0-1) based on delivery performance
        """
        if not completed_pos:
            return 0.8  # Default for new suppliers
        
        total_delay_days = 0
        on_time_count = 0
        
        for po in completed_pos:
            try:
                expected = datetime.fromisoformat(po['expectedDate'].replace('Z', '+00:00'))
                actual = datetime.fromisoformat(po['actualDate'].replace('Z', '+00:00'))
                
                delay = (actual - expected).days
                if delay <= 0:
                    on_time_count += 1
                else:
                    total_delay_days += delay
            except (KeyError, ValueError):
                continue
        
        total_pos = len(completed_pos)
        avg_delay = total_delay_days / total_pos if total_pos > 0 else 0
        
        # Score: 1 - (avg_delay / 30), minimum 0
        reliability = max(0, 1 - (avg_delay / 30))
        
        # Bonus for on-time percentage
        on_time_pct = on_time_count / total_pos if total_pos > 0 else 0
        reliability = (reliability * 0.7) + (on_time_pct * 0.3)
        
        return round(min(1.0, reliability), 2)
    
    def calculate_quality(
        self, 
        completed_pos: List[Dict]
    ) -> float:
        """
        Calculate quality score (0-1) based on complaints/defects
        """
        if not completed_pos:
            return 0.85  # Default for new suppliers
        
        # In a real implementation, this would check complaint records
        # For now, use a simplified approach based on item quality
        total_items = 0
        defective_items = 0
        
        for po in completed_pos:
            items = po.get('items', [])
            for item in items:
                qty = item.get('quantity', 0)
                total_items += qty
                # Assume 2% defect rate for simulation
                # In reality, this would come from quality control data
                defective_items += qty * 0.02
        
        if total_items == 0:
            return 0.85
        
        defect_rate = defective_items / total_items
        quality_score = max(0, 1 - (defect_rate * 10))  # 10% defect rate = 0 score
        
        return round(min(1.0, quality_score), 2)
    
    def calculate_price_score(
        self,
        completed_pos: List[Dict],
        market_avg_prices: Optional[Dict[str, float]] = None
    ) -> float:
        """
        Calculate price competitiveness score (0-1)
        """
        if not completed_pos:
            return 0.8  # Default for new suppliers
        
        # Calculate average price variance
        variances = []
        
        for po in completed_pos:
            items = po.get('items', [])
            for item in items:
                product_code = item.get('productCode', '')
                unit_cost = item.get('unitCost', 0)
                
                # If we have market average, compare
                if market_avg_prices and product_code in market_avg_prices:
                    market_avg = market_avg_prices[product_code]
                    if market_avg > 0:
                        variance_pct = (unit_cost - market_avg) / market_avg
                        variances.append(variance_pct)
        
        if not variances:
            return 0.8  # Default if no comparison data
        
        avg_variance = sum(variances) / len(variances)
        
        # Lower price = higher score
        # If 20% cheaper than market, score = 1.0
        # If 20% more expensive, score = 0.0
        price_score = max(0, 1 - (avg_variance / 0.2))
        
        return round(min(1.0, price_score), 2)
    
    def calculate_overall_score(
        self,
        reliability: float,
        quality: float,
        price: float
    ) -> float:
        """
        Calculate weighted overall score
        """
        overall = (
            self.weights['reliability'] * reliability +
            self.weights['quality'] * quality +
            self.weights['price'] * price
        )
        return round(min(1.0, overall), 2)
    
    def score_supplier(
        self,
        supplier_id: str,
        completed_pos: List[Dict],
        market_avg_prices: Optional[Dict[str, float]] = None
    ) -> Dict:
        """
        Complete supplier scoring
        """
        reliability = self.calculate_reliability(completed_pos)
        quality = self.calculate_quality(completed_pos)
        price = self.calculate_price_score(completed_pos, market_avg_prices)
        overall = self.calculate_overall_score(reliability, quality, price)
        
        return {
            "supplierId": supplier_id,
            "reliabilityScore": reliability,
            "qualityScore": quality,
            "priceScore": price,
            "overallScore": overall,
            "scoredAt": datetime.now().isoformat()
        }


# Singleton instance
scorer = SupplierScorer()
