/**
 * Datos estáticos del modo demo (Fase 12).
 *
 * Nada de esto toca Supabase, IndexedDB ni la base real: es un sandbox de solo
 * lectura para que un inversor vea catálogo, ventas y caja sin credenciales.
 */

export interface DemoProducto {
  id: string;
  nombre: string;
  categoria: string;
  codigo: string;
  precio: number;
  stock: number;
  imagen: string;
}

export interface DemoVenta {
  id: string;
  fecha: string;
  cliente: string;
  detalle: string;
  total: number;
  medio: "Efectivo" | "Transferencia" | "Cuenta corriente";
  estado: "Pagada" | "Pendiente";
}

export interface DemoCaja {
  ventasDelDia: number;
  efectivo: number;
  transferencias: number;
  gastos: number;
  saldo: number;
  cierre: string;
}

export const DEMO_PRODUCTOS: readonly DemoProducto[] = [
  { id: "demo-01", nombre: "Vestido midi de satén", categoria: "Ropa", codigo: "COU-ROP-001", precio: 88900, stock: 5, imagen: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-02", nombre: "Blusa de seda marfil", categoria: "Ropa", codigo: "COU-ROP-002", precio: 45200, stock: 2, imagen: "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-03", nombre: "Falda plisada azul", categoria: "Ropa", codigo: "COU-ROP-003", precio: 52400, stock: 8, imagen: "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-04", nombre: "Blazer oversized camel", categoria: "Ropa", codigo: "COU-ROP-004", precio: 118000, stock: 3, imagen: "https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-05", nombre: "Cartera de cuero cognac", categoria: "Accesorios", codigo: "COU-ACC-001", precio: 124000, stock: 1, imagen: "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-06", nombre: "Aros de plata trenzados", categoria: "Accesorios", codigo: "COU-ACC-002", precio: 18900, stock: 12, imagen: "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-07", nombre: "Pañuelo de seda botánico", categoria: "Accesorios", codigo: "COU-ACC-003", precio: 26900, stock: 7, imagen: "https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-08", nombre: "Cinturón de cuero trenzado", categoria: "Accesorios", codigo: "COU-ACC-004", precio: 34900, stock: 6, imagen: "https://images.unsplash.com/photo-1566150905458-1bf1fc113f0d?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-09", nombre: "Perfume Ámbar 50 ml", categoria: "Perfumes", codigo: "COU-PER-001", precio: 63700, stock: 4, imagen: "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-10", nombre: "Eau de parfum Jardín", categoria: "Perfumes", codigo: "COU-PER-002", precio: 58900, stock: 9, imagen: "https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-11", nombre: "Perfume Vainilla 30 ml", categoria: "Perfumes", codigo: "COU-PER-003", precio: 42500, stock: 2, imagen: "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-12", nombre: "Bruma de rosas", categoria: "Perfumes", codigo: "COU-PER-004", precio: 21900, stock: 15, imagen: "https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-13", nombre: "Botinetas de cuero negro", categoria: "Calzado", codigo: "COU-CAL-001", precio: 98900, stock: 4, imagen: "https://images.unsplash.com/photo-1615634260167-c8cdede054de?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-14", nombre: "Sandalias de tiras", categoria: "Calzado", codigo: "COU-CAL-002", precio: 68900, stock: 6, imagen: "https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-15", nombre: "Zapatillas blancas minimal", categoria: "Calzado", codigo: "COU-CAL-003", precio: 74900, stock: 10, imagen: "https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-16", nombre: "Mules de terciopelo", categoria: "Calzado", codigo: "COU-CAL-004", precio: 62900, stock: 1, imagen: "https://images.unsplash.com/photo-1600269452121-4f2416e55c28?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-17", nombre: "Vela de soja ámbar", categoria: "Hogar", codigo: "COU-HOG-001", precio: 18500, stock: 14, imagen: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-18", nombre: "Juego de tazas de cerámica", categoria: "Hogar", codigo: "COU-HOG-002", precio: 23400, stock: 5, imagen: "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-19", nombre: "Manta de algodón crudo", categoria: "Hogar", codigo: "COU-HOG-003", precio: 38900, stock: 3, imagen: "https://images.unsplash.com/photo-1519710164239-da123dc03ef4?auto=format&fit=crop&w=800&h=1000&q=80" },
  { id: "demo-20", nombre: "Espejo de pared arco", categoria: "Hogar", codigo: "COU-HOG-004", precio: 61900, stock: 2, imagen: "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=800&h=1000&q=80" },
];

export const DEMO_VENTAS: readonly DemoVenta[] = [
  { id: "V-1042", fecha: "Hoy · 10:24", cliente: "Marina López", detalle: "Vestido midi + aros", total: 107800, medio: "Transferencia", estado: "Pagada" },
  { id: "V-1041", fecha: "Hoy · 09:58", cliente: "Sofía Pereyra", detalle: "Cartera cognac", total: 124000, medio: "Efectivo", estado: "Pagada" },
  { id: "V-1040", fecha: "Ayer · 18:30", cliente: "Lucía Fernández", detalle: "Perfume Ámbar x2", total: 127400, medio: "Cuenta corriente", estado: "Pendiente" },
  { id: "V-1039", fecha: "Ayer · 16:05", cliente: "Camila Ruiz", detalle: "Botinetas + pañuelo", total: 125800, medio: "Transferencia", estado: "Pagada" },
  { id: "V-1038", fecha: "Ayer · 12:12", cliente: "Valentina Soto", detalle: "Blazer camel", total: 118000, medio: "Efectivo", estado: "Pagada" },
  { id: "V-1037", fecha: "12 nov · 11:40", cliente: "Josefina Díaz", detalle: "Set de tazas + vela", total: 41900, medio: "Transferencia", estado: "Pagada" },
];

export const DEMO_CAJA: DemoCaja = {
  ventasDelDia: 231800,
  efectivo: 124000,
  transferencias: 107800,
  gastos: 18500,
  saldo: 213300,
  cierre: "Cierre de hoy · 20:00",
};
