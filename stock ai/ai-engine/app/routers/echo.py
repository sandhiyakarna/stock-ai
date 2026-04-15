from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, Dict, Any
import os
from openai import OpenAI

router = APIRouter()

class EchoRequest(BaseModel):
    text: str
    userId: str

class EchoResponse(BaseModel):
    intent: str
    entities: Dict[str, Any]
    confidence: float
    confirmationMessage: str
    action: str
    params: Dict[str, Any]

@router.post("/parse")
async def parse_echo(request: EchoRequest) -> EchoResponse:
    """
    Parse NLP command using OpenAI GPT-4
    Returns structured intent for backend execution
    """
    try:
        client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
        
        system_prompt = """
        You are ECHO, the NexaStock AI inventory assistant. Parse user commands into structured intents.
        Always respond ONLY in JSON format with these fields:
        {
            "intent": one of [DISPATCH_ORDER, CREATE_PURCHASE_ORDER, START_WIP_BATCH,
                             QUERY_STOCKOUT, QUERY_INVENTORY_VALUE, QUERY_ORDERS,
                             CHECK_STOCK, UNKNOWN],
            "entities": { "productCode": str, "quantity": int, "customerCode": str,
                        "supplierCode": str, "batchName": str, "dateRange": str },
            "confidence": 0.0-1.0,
            "confirmationMessage": "human-readable summary of what will happen",
            "params": { ...structured params for backend action... }
        }
        Understand both English and Hindi (Hinglish). Be forgiving of informal phrasing.
        """
        
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": request.text}
            ],
            temperature=0,
            response_format={"type": "json_object"}
        )
        
        result = response.choices[0].message.content
        
        # Parse JSON response
        import json
        parsed = json.loads(result)
        
        return EchoResponse(
            intent=parsed.get("intent", "UNKNOWN"),
            entities=parsed.get("entities", {}),
            confidence=parsed.get("confidence", 0.0),
            confirmationMessage=parsed.get("confirmationMessage", ""),
            action=parsed.get("intent", "unknown").lower(),
            params=parsed.get("params", {})
        )
    except Exception as e:
        # Fallback to simple keyword matching if OpenAI fails
        text_lower = request.text.lower()
        
        intent = "UNKNOWN"
        entities = {}
        confidence = 0.3
        confirmation = "I didn't understand that command. Please try again."
        
        if "dispatch" in text_lower or "send" in text_lower:
            intent = "DISPATCH_ORDER"
            confirmation = "I can help dispatch an order. Please specify the product and quantity."
        elif "purchase" in text_lower or "order" in text_lower:
            intent = "CREATE_PURCHASE_ORDER"
            confirmation = "I can help create a purchase order. Please specify the product and supplier."
        elif "stock" in text_lower and ("check" in text_lower or "how much" in text_lower):
            intent = "CHECK_STOCK"
            confirmation = "I can check stock levels. Please specify the product."
        elif "inventory" in text_lower and ("value" in text_lower or "worth" in text_lower):
            intent = "QUERY_INVENTORY_VALUE"
            confirmation = "I'll check the total inventory value."
        
        return EchoResponse(
            intent=intent,
            entities=entities,
            confidence=confidence,
            confirmationMessage=confirmation,
            action=intent.lower(),
            params={}
        )
