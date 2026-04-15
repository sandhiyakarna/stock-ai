"""
ECHO NLP Intent Parser
Parses user commands into structured intents using LangChain + OpenAI
"""
from typing import Dict, Any, List, Optional
import json
import os

try:
    from langchain_openai import ChatOpenAI
    from langchain.schema import HumanMessage, SystemMessage
    LANGCHAIN_AVAILABLE = True
except ImportError:
    LANGCHAIN_AVAILABLE = False


class IntentParser:
    """
    Parses natural language commands into structured inventory actions
    """
    
    VALID_INTENTS = [
        "DISPATCH_ORDER",
        "CREATE_PURCHASE_ORDER", 
        "START_WIP_BATCH",
        "QUERY_STOCKOUT",
        "QUERY_INVENTORY_VALUE",
        "QUERY_ORDERS",
        "CHECK_STOCK",
        "UPDATE_STOCK",
        "UNKNOWN"
    ]
    
    SYSTEM_PROMPT = """You are ECHO, the NexaStock AI inventory assistant. Parse user commands into structured intents.

Always respond ONLY in valid JSON format with these exact fields:
{
    "intent": one of [DISPATCH_ORDER, CREATE_PURCHASE_ORDER, START_WIP_BATCH, 
                      QUERY_STOCKOUT, QUERY_INVENTORY_VALUE, QUERY_ORDERS, 
                      CHECK_STOCK, UPDATE_STOCK, UNKNOWN],
    "entities": {
        "productCode": "string or null",
        "quantity": number or null,
        "customerCode": "string or null", 
        "supplierCode": "string or null",
        "batchName": "string or null",
        "dateRange": "string or null",
        "orderNo": "string or null"
    },
    "confidence": 0.0-1.0,
    "confirmationMessage": "Human-readable summary of what action will be taken",
    "params": {
        "additional context-specific parameters"
    }
}

Understand both English and Hindi (Hinglish). Be forgiving of informal phrasing.

Examples:
- "dispatch 50 units of P001 to customer ABC" -> intent: DISPATCH_ORDER, entities: {productCode: "P001", quantity: 50, customerCode: "ABC"}
- "kitne stock hai PROD-001 ka" -> intent: CHECK_STOCK, entities: {productCode: "PROD-001"}
- "inventory value kya hai" -> intent: QUERY_INVENTORY_VALUE
- "purchase order create karo 100 units P002 from SUP-001" -> intent: CREATE_PURCHASE_ORDER
- "show pending orders" -> intent: QUERY_ORDERS
- "start WIP batch for Assembly" -> intent: START_WIP_BATCH, entities: {batchName: "Assembly"}

Important:
- For DISPATCH_ORDER: Must have productCode, quantity, and customer reference
- For CREATE_PURCHASE_ORDER: Must have productCode, quantity, and supplier reference  
- For START_WIP_BATCH: Must have batchName
- For CHECK_STOCK: Must have productCode
- Confirmation message should clearly explain the action in simple language
"""

    def __init__(self, api_key: str = None):
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")
        self.model = None
        
        if LANGCHAIN_AVAILABLE and self.api_key:
            self.model = ChatOpenAI(
                model="gpt-4o-mini",
                temperature=0,
                api_key=self.api_key
            )
    
    def parse(self, text: str) -> Dict[str, Any]:
        """
        Parse user command text into structured intent
        
        Args:
            text: User's natural language command
            
        Returns:
            Dictionary with intent, entities, confidence, etc.
        """
        if not self.model:
            # Fallback to rule-based parsing if OpenAI not available
            return self._fallback_parse(text)
        
        try:
            messages = [
                SystemMessage(content=self.SYSTEM_PROMPT),
                HumanMessage(content=text)
            ]
            
            response = self.model.invoke(messages)
            
            # Parse JSON response
            try:
                result = json.loads(response.content)
                return self._validate_response(result, text)
            except json.JSONDecodeError:
                # If JSON parsing fails, extract using fallback
                return self._fallback_parse(text)
                
        except Exception as e:
            print(f"[IntentParser] Error: {e}")
            return self._fallback_parse(text)
    
    def _validate_response(self, result: Dict, original_text: str) -> Dict:
        """Validate and normalize the parsed response"""
        intent = result.get("intent", "UNKNOWN")
        if intent not in self.VALID_INTENTS:
            intent = "UNKNOWN"
        
        entities = result.get("entities", {})
        
        # Normalize quantity to number
        if entities.get("quantity"):
            try:
                entities["quantity"] = int(entities["quantity"])
            except (ValueError, TypeError):
                entities["quantity"] = None
        
        return {
            "intent": intent,
            "entities": entities,
            "confidence": min(1.0, max(0.0, result.get("confidence", 0.5))),
            "confirmationMessage": result.get("confirmationMessage", self._generate_confirmation(intent, entities, original_text)),
            "action": intent.lower(),
            "params": result.get("params", {}),
            "originalText": original_text
        }
    
    def _fallback_parse(self, text: str) -> Dict[str, Any]:
        """Rule-based fallback parsing when OpenAI is not available"""
        text_lower = text.lower()
        
        # Extract common entities with regex-like patterns
        import re
        
        # Look for product codes (format: letters/digits/hyphens)
        product_match = re.search(r'([A-Z]{2,}-\d{3,}|\bP\d{3,}|PROD-\d{3,})', text, re.IGNORECASE)
        product_code = product_match.group(1).upper() if product_match else None
        
        # Look for quantities
        qty_match = re.search(r'(\d+)\s*(?:unit|pcs|pieces|quantity|qty)?', text, re.IGNORECASE)
        quantity = int(qty_match.group(1)) if qty_match else None
        
        # Look for customer/supplier codes
        cust_match = re.search(r'(?:customer|client|cust)\s+(\w+)|(\bCUST-\w+|C\d{3,})', text, re.IGNORECASE)
        customer_code = cust_match.group(1) or cust_match.group(2) if cust_match else None
        
        supp_match = re.search(r'(?:supplier|vendor|supp)\s+(\w+)|(\bSUP-\w+|SUP\d{3,})', text, re.IGNORECASE)
        supplier_code = supp_match.group(1) or supp_match.group(2) if supp_match else None
        
        # Look for order numbers
        order_match = re.search(r'(?:order|so|po)\s*[-]?\s*(\d+)', text, re.IGNORECASE)
        order_no = order_match.group(1) if order_match else None
        
        # Determine intent based on keywords
        intent = "UNKNOWN"
        
        dispatch_keywords = ['dispatch', 'send', 'ship', 'deliver', 'bhejo', 'dispatch karo']
        if any(kw in text_lower for kw in dispatch_keywords):
            intent = "DISPATCH_ORDER"
        
        po_keywords = ['purchase', 'buy', 'order from', 'po create', 'khareedo', 'purchase karo']
        if any(kw in text_lower for kw in po_keywords):
            intent = "CREATE_PURCHASE_ORDER"
        
        wip_keywords = ['wip', 'batch start', 'production start', 'manufacturing start', 'batch banao']
        if any(kw in text_lower for kw in wip_keywords):
            intent = "START_WIP_BATCH"
        
        stockout_keywords = ['stockout', 'when will stock finish', 'kb khatam hoga']
        if any(kw in text_lower for kw in stockout_keywords):
            intent = "QUERY_STOCKOUT"
        
        value_keywords = ['inventory value', 'total value', 'kitna paisa', 'worth', 'valuation']
        if any(kw in text_lower for kw in value_keywords):
            intent = "QUERY_INVENTORY_VALUE"
        
        orders_keywords = ['orders', 'pending', 'show orders', 'sab orders', 'kitne orders']
        if any(kw in text_lower for kw in orders_keywords):
            intent = "QUERY_ORDERS"
        
        stock_keywords = ['stock', 'quantity', 'available', 'kitna hai', 'check kar', 'stock kitna']
        if any(kw in text_lower for kw in stock_keywords) and intent == "UNKNOWN":
            intent = "CHECK_STOCK"
        
        update_keywords = ['update', 'change', 'adjust', 'badlo', 'update karo']
        if any(kw in text_lower for kw in update_keywords):
            intent = "UPDATE_STOCK"
        
        entities = {
            "productCode": product_code,
            "quantity": quantity,
            "customerCode": customer_code,
            "supplierCode": supplier_code,
            "orderNo": order_no,
            "batchName": None,
            "dateRange": None
        }
        
        return {
            "intent": intent,
            "entities": entities,
            "confidence": 0.6 if intent != "UNKNOWN" else 0.3,
            "confirmationMessage": self._generate_confirmation(intent, entities, text),
            "action": intent.lower(),
            "params": {},
            "originalText": text
        }
    
    def _generate_confirmation(self, intent: str, entities: Dict, text: str) -> str:
        """Generate human-readable confirmation message"""
        product = entities.get("productCode", "")
        qty = entities.get("quantity", "")
        customer = entities.get("customerCode", "")
        supplier = entities.get("supplierCode", "")
        
        confirmations = {
            "DISPATCH_ORDER": f"I'll dispatch {qty} units of {product} to {customer}." if all([qty, product, customer]) else "I'll help you dispatch an order.",
            "CREATE_PURCHASE_ORDER": f"I'll create a purchase order for {qty} units of {product} from {supplier}." if all([qty, product, supplier]) else "I'll help you create a purchase order.",
            "START_WIP_BATCH": "I'll start a new WIP batch.",
            "QUERY_STOCKOUT": f"I'll check when {product} will stock out." if product else "I'll check stockout dates.",
            "QUERY_INVENTORY_VALUE": "I'll show you the total inventory value.",
            "QUERY_ORDERS": "I'll show you the pending orders.",
            "CHECK_STOCK": f"I'll check the stock level for {product}." if product else "I'll check stock levels.",
            "UPDATE_STOCK": f"I'll update the stock for {product}." if product else "I'll help you update stock.",
            "UNKNOWN": "I'm not sure what you want to do. Try asking about orders, stock, or inventory value."
        }
        
        return confirmations.get(intent, "I'll process your request.")


# Singleton instance
parser = IntentParser()
