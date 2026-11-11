import Dexie, { type EntityTable } from "dexie";
import type { 
  Cliente, 
  Producto, 
  Venta, 
  VentaItem, 
  Cuota, 
  Pago 
} from "@/types/models";

export interface SyncQueueItem {
  id: string; // UUID
  table: "clientes" | "productos" | "ventas" | "venta_items" | "cuotas" | "pagos";
  action: "INSERT" | "UPDATE" | "DELETE";
  recordId: string;
  payload: any;
  status: "pending" | "syncing" | "failed" | "synced";
  errorMessage?: string;
  retryCount: number;
  created_at: string;
  updated_at: string;
}

export interface LocalUserProfile {
  id: string; // user_id
  email: string;
  nombre: string;
  negocio_nombre?: string;
  telefono?: string;
  last_synced_at?: string;
}

class CrediControlDatabase extends Dexie {
  clientes!: EntityTable<Cliente, "id">;
  productos!: EntityTable<Producto, "id">;
  ventas!: EntityTable<Venta, "id">;
  venta_items!: EntityTable<VentaItem, "id">;
  cuotas!: EntityTable<Cuota, "id">;
  pagos!: EntityTable<Pago, "id">;
  sync_queue!: EntityTable<SyncQueueItem, "id">;
  user_profile!: EntityTable<LocalUserProfile, "id">;

  constructor() {
    super("CrediControlDB");
    this.version(1).stores({
      clientes: "id, user_id, nombre, telefono, activo, created_at",
      productos: "id, user_id, nombre, categoria, activo, stock_actual, created_at",
      ventas: "id, user_id, cliente_id, fecha, estado, created_at",
      venta_items: "id, user_id, venta_id, producto_id, created_at",
      cuotas: "id, user_id, venta_id, fecha_vencimiento, estado, created_at",
      pagos: "id, user_id, cuota_id, venta_id, fecha_pago, created_at",
      sync_queue: "id, table, action, recordId, status, created_at",
      user_profile: "id, email",
    });
  }
}

export const db = new CrediControlDatabase();
