export type ReservationStatus = "PENDING" | "CONFIRMED" | "RELEASED";

export interface WarehouseStock {
  warehouseId: string;
  warehouseName: string;
  location: string;
  total: number;
  reserved: number;
  available: number;
}

export interface ProductWithStock {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  price: number;
  stocks: WarehouseStock[];
}

export interface ReservationDetail {
  id: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  status: ReservationStatus;
  expiresAt: string;
  createdAt: string;
  product: {
    id: string;
    name: string;
    description: string;
    imageUrl: string | null;
    price: number;
  };
  warehouseName: string;
}

export interface ApiError {
  error: string;
  code?: string;
}
