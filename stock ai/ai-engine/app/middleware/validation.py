from pydantic import BaseModel, validator, Field, ValidationError
from typing import List, Optional
from datetime import datetime, date
import re
from fastapi import HTTPException
import logging

logger = logging.getLogger(__name__)


class SecureHistoricalDataPoint(BaseModel):
    """Validated historical data point for forecasting"""
    date: str = Field(..., max_length=50)
    quantity: int = Field(..., ge=0, le=1000000)
    value: float = Field(..., ge=0, le=1000000000)
    
    @validator('date')
    def validate_date(cls, v):
        """Prevent injection through date strings and validate format"""
        # Prevent null bytes
        if '\x00' in v:
            raise ValueError('Invalid character in date')
        
        # Validate ISO format
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', v):
            raise ValueError('Invalid date format. Use YYYY-MM-DD')
        
        try:
            parsed_date = datetime.strptime(v, '%Y-%m-%d').date()
        except ValueError:
            raise ValueError('Invalid date value')
        
        # Prevent future dates
        if parsed_date > date.today():
            raise ValueError('Date cannot be in the future')
        
        # Prevent dates too far in the past (older than 5 years)
        if (date.today() - parsed_date).days > 1825:
            raise ValueError('Date cannot be older than 5 years')
        
        return v
    
    @validator('quantity')
    def validate_quantity(cls, v):
        """Validate quantity for reasonable bounds"""
        if v < 0:
            raise ValueError('Quantity cannot be negative')
        if v > 1000000:
            raise ValueError('Quantity exceeds maximum allowed value (1,000,000)')
        return v
    
    @validator('value')
    def validate_value(cls, v):
        """Validate value for reasonable bounds"""
        if v < 0:
            raise ValueError('Value cannot be negative')
        if v > 1000000000:
            raise ValueError('Value exceeds maximum allowed value (1 billion)')
        return v


class SecureForecastRequest(BaseModel):
    """Secure forecast request with comprehensive validation"""
    productId: str = Field(..., min_length=1, max_length=100)
    historicalData: List[SecureHistoricalDataPoint] = Field(..., min_items=1, max_items=1000)
    
    @validator('productId')
    def validate_product_id(cls, v):
        """Validate product ID format (UUID)"""
        # Remove any potential injection characters
        v = v.replace('\x00', '').strip()
        
        # UUID format validation
        uuid_pattern = r'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
        if not re.match(uuid_pattern, v, re.IGNORECASE):
            raise ValueError('Invalid product ID format - must be a valid UUID')
        
        return v.lower()
    
    @validator('historicalData')
    def validate_data_points(cls, v):
        """Check for data anomalies and potential data poisoning"""
        if len(v) < 1:
            raise ValueError('At least one historical data point required')
        
        if len(v) > 1000:
            raise ValueError('Too many data points. Maximum: 1000')
        
        # Check for duplicate dates
        dates = [point.date for point in v]
        if len(dates) != len(set(dates)):
            raise ValueError('Duplicate dates found in historical data')
        
        # Check for data anomalies
        quantities = [point.quantity for point in v]
        values = [point.value for point in v]
        
        if quantities:
            mean_qty = sum(quantities) / len(quantities)
            std_qty = (sum((x - mean_qty) ** 2 for x in quantities) / len(quantities)) ** 0.5
            
            for i, point in enumerate(v):
                # Detect potential data poisoning (outliers)
                if std_qty > 0 and abs(point.quantity - mean_qty) > (6 * std_qty):
                    raise ValueError(
                        f'Anomalous data point detected at index {i}. '
                        f'Quantity {point.quantity} is more than 6 standard deviations from mean.'
                    )
                
                # Check for unrealistic quantity spikes
                if point.quantity > mean_qty * 100 and mean_qty > 0:
                    raise ValueError(
                        f'Suspicious data spike at index {i}. '
                        f'Quantity {point.quantity} is more than 100x the average.'
                    )
        
        # Check for value consistency
        for i, point in enumerate(v):
            if point.value > 0 and point.quantity > 0:
                unit_value = point.value / point.quantity
                if unit_value > 1000000:
                    raise ValueError(
                        f'Unrealistic unit value at index {i}: {unit_value}'
                    )
        
        return v


class SecureAnomalyDetectionRequest(BaseModel):
    """Secure anomaly detection request"""
    productId: str = Field(..., min_length=1, max_length=100)
    startDate: Optional[str] = Field(None, max_length=50)
    endDate: Optional[str] = Field(None, max_length=50)
    
    @validator('productId')
    def validate_product_id(cls, v):
        """Validate product ID format"""
        v = v.replace('\x00', '').strip()
        
        uuid_pattern = r'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
        if not re.match(uuid_pattern, v, re.IGNORECASE):
            raise ValueError('Invalid product ID format - must be a valid UUID')
        
        return v.lower()
    
    @validator('startDate', 'endDate')
    def validate_dates(cls, v):
        """Validate date formats"""
        if v is None:
            return v
        
        if '\x00' in v:
            raise ValueError('Invalid character in date')
        
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', v):
            raise ValueError('Invalid date format. Use YYYY-MM-DD')
        
        try:
            parsed = datetime.strptime(v, '%Y-%m-%d').date()
        except ValueError:
            raise ValueError('Invalid date value')
        
        if parsed > date.today():
            raise ValueError('Date cannot be in the future')
        
        return v
    
    @validator('endDate')
    def validate_date_range(cls, v, values):
        """Validate that end date is after start date"""
        if v is None:
            return v
        
        start = values.get('startDate')
        if start is None:
            return v
        
        start_date = datetime.strptime(start, '%Y-%m-%d').date()
        end_date = datetime.strptime(v, '%Y-%m-%d').date()
        
        if end_date < start_date:
            raise ValueError('End date must be after start date')
        
        # Max date range of 2 years
        if (end_date - start_date).days > 730:
            raise ValueError('Date range cannot exceed 2 years')
        
        return v


class SecureSimulationRequest(BaseModel):
    """Secure simulation request"""
    productId: str = Field(..., min_length=1, max_length=100)
    scenarios: List[dict] = Field(..., max_items=10)
    
    @validator('productId')
    def validate_product_id(cls, v):
        """Validate product ID format"""
        v = v.replace('\x00', '').strip()
        
        uuid_pattern = r'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
        if not re.match(uuid_pattern, v, re.IGNORECASE):
            raise ValueError('Invalid product ID format - must be a valid UUID')
        
        return v.lower()
    
    @validator('scenarios')
    def validate_scenarios(cls, v):
        """Validate simulation scenarios"""
        if len(v) > 10:
            raise ValueError('Maximum 10 scenarios allowed')
        
        for i, scenario in enumerate(v):
            # Check for forbidden keys that could lead to injection
            forbidden_keys = {'__proto__', 'constructor', 'prototype'}
            if any(key in forbidden_keys for key in scenario.keys()):
                raise ValueError(f'Invalid keys in scenario {i}')
            
            # Validate numeric values
            for key, value in scenario.items():
                if isinstance(value, (int, float)):
                    if value > 1000000000:
                        raise ValueError(f'Value too large in scenario {i}, key {key}')
                    if value < -1000000000:
                        raise ValueError(f'Value too small in scenario {i}, key {key}')
                
                if isinstance(value, str):
                    # Prevent injection in string values
                    if '\x00' in value or len(value) > 1000:
                        raise ValueError(f'Invalid string value in scenario {i}, key {key}')
        
        return v


# Error handling wrapper
def handle_validation_errors(func):
    """Decorator to handle validation errors consistently"""
    from functools import wraps
    
    @wraps(func)
    async def wrapper(*args, **kwargs):
        try:
            return await func(*args, **kwargs)
        except ValidationError as e:
            errors = []
            for error in e.errors():
                errors.append({
                    'field': '.'.join(str(x) for x in error['loc']),
                    'message': error['msg'],
                    'type': error['type'],
                })
            
            logger.warning(f'Validation error: {errors}')
            raise HTTPException(
                status_code=400,
                detail={
                    'error': 'Validation failed',
                    'code': 'VALIDATION_ERROR',
                    'details': errors,
                }
            )
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f'Unexpected error: {str(e)}', exc_info=True)
            raise HTTPException(
                status_code=500,
                detail={
                    'error': 'Internal server error',
                    'code': 'INTERNAL_ERROR',
                }
            )
    
    return wrapper


# Input sanitization helpers
def sanitize_string(value: str, max_length: int = 1000) -> str:
    """Sanitize string input"""
    if not isinstance(value, str):
        raise ValueError('Expected string value')
    
    # Remove null bytes
    value = value.replace('\x00', '')
    
    # Trim
    value = value.strip()
    
    # Limit length
    value = value[:max_length]
    
    return value


def sanitize_numeric(value, min_val: float = None, max_val: float = None) -> float:
    """Sanitize numeric input"""
    try:
        num = float(value)
    except (ValueError, TypeError):
        raise ValueError('Expected numeric value')
    
    if min_val is not None and num < min_val:
        raise ValueError(f'Value must be at least {min_val}')
    
    if max_val is not None and num > max_val:
        raise ValueError(f'Value must be at most {max_val}')
    
    return num


def validate_uuid(value: str) -> str:
    """Validate UUID format"""
    value = sanitize_string(value, 100)
    
    uuid_pattern = r'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    if not re.match(uuid_pattern, value, re.IGNORECASE):
        raise ValueError('Invalid UUID format')
    
    return value.lower()
