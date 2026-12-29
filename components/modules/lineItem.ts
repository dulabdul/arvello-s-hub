export interface LineItem {
  id: string;
  description: string;
  quantity: number;
  rate: number;
}

export function newLineItem(values: Partial<LineItem> = {}): LineItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    description: "",
    quantity: 1,
    rate: 0,
    ...values,
  };
}
