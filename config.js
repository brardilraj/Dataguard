export const PHONE_RULES = [
  { country: 'Singapore', code: 'SG', minLen: 8, maxLen: 8, prefixes: ['8','9'] },
  { country: 'India',     code: 'IN', minLen: 10, maxLen: 10, prefixes: ['6','7','8','9'] },
  { country: 'USA',       code: 'US', minLen: 10, maxLen: 10, prefixes: [] },
  { country: 'UK',        code: 'GB', minLen: 10, maxLen: 11, prefixes: [] },
  { country: 'Malaysia',  code: 'MY', minLen: 9,  maxLen: 11, prefixes: ['0'] },
  { country: 'Australia', code: 'AU', minLen: 9,  maxLen: 9,  prefixes: [] },
];

export const DATE_FORMATS = [
  { label: 'YYYY-MM-DD',            regex: /^\d{4}-\d{2}-\d{2}$/ },
  { label: 'DD/MM/YYYY',            regex: /^\d{2}\/\d{2}\/\d{4}$/ },
  { label: 'MM/DD/YYYY',            regex: /^\d{2}\/\d{2}\/\d{4}$/ },
  { label: 'YYYY-MM-DD HH:mm:ss',   regex: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/ },
  { label: 'DD/MM/YYYY HH:mm',      regex: /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/ },
  { label: 'ISO 8601',              regex: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/ },
];

export const PAYMENT_MODES = ['CARD','UPI','CASH','BANK_TRANSFER','WALLET','COD','CREDIT','DEBIT','PAYPAL','STRIPE'];

export const FIELD_TYPES = [
  'phone','country_code','date','email','amount','order_id',
  'product_id','quantity','payment_mode','name','address','ignore'
];

export const AUTO_DETECT = {
  phone:        ['phone','mobile','contact','tel','phone_number','mob'],
  country_code: ['country','country_code','cc','nation'],
  date:         ['date','order_date','created_at','timestamp','purchase_date','txn_date'],
  email:        ['email','email_address','mail'],
  amount:       ['amount','total','price','payment_amount','cost','value'],
  order_id:     ['order_id','orderid','order_no','transaction_id','txn_id','ref'],
  product_id:   ['product_id','productid','sku','item_id','pid'],
  quantity:     ['quantity','qty','units','count'],
  payment_mode: ['payment_mode','payment_method','method','mode','pay_type'],
};
