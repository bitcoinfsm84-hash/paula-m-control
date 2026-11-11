"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { 
  Lock, 
  Mail, 
  Sparkles, 
  ShieldCheck, 
  Smartphone,
  Eye,
  EyeOff,
  LogOut,
  CheckCircle2,
  RefreshCw
} from "lucide-react";
import { MobileContainer } from "@/components/layout/MobileContainer";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { pullDataFromSupabase, syncPendingQueue } from "@/db/syncEngine";
import { useBusinessProfile } from "@/hooks/useData";
import { Store, Check } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const { profile, updateProfile } = useBusinessProfile();
  const [negocioNombre, setNegocioNombre] = useState(profile.negocio_nombre || "Mi Negocio");
  const [telefonoNegocio, setTelefonoNegocio] = useState(profile.telefono || "");
  const [perfilGuardado, setPerfilGuardado] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [syncStatus, setSyncStatus] = useState<string>("");

  useEffect(() => {
    if (profile.negocio_nombre) {
      setNegocioNombre(profile.negocio_nombre);
    }
    if (profile.telefono) {
      setTelefonoNegocio(profile.telefono);
    }
  }, [profile]);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setCurrentUser(session.user);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setCurrentUser(session?.user || null);
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    try {
      setIsLoading(true);
      setErrorMessage("");
      const supabase = createClient();

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        // Si no existe, permitir registrar a la dueña
        if (error.message.includes("Invalid login credentials")) {
          setErrorMessage("Credenciales incorrectas o usuaria no registrada.");
        } else {
          setErrorMessage(error.message);
        }
        return;
      }

      if (data?.user) {
        setCurrentUser(data.user);
        // Sincronizar datos de la nube hacia el teléfono
        await pullDataFromSupabase();
        router.push("/");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Error al iniciar sesión.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterOwner = async () => {
    if (!email || !password) {
      setErrorMessage("Ingresa correo y contraseña para crear la cuenta.");
      return;
    }

    try {
      setIsLoading(true);
      setErrorMessage("");
      const supabase = createClient();

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      if (data.user) {
        alert("¡Cuenta creada exitosamente! Ya puedes iniciar sesión.");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Error al registrar cuenta.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setCurrentUser(null);
  };

  const handleManualSync = async () => {
    setSyncStatus("Sincronizando...");
    try {
      const res = await syncPendingQueue();
      await pullDataFromSupabase();
      setSyncStatus(`✓ Sincronizado (${res.successCount} subidos)`);
      setTimeout(() => setSyncStatus(""), 3000);
    } catch (err) {
      setSyncStatus("Error al sincronizar");
    }
  };

  return (
    <MobileContainer withBottomNav={true}>
      <div className="flex-1 flex flex-col justify-center p-6 space-y-6">
        {/* Encabezado e Icono de Marca */}
        <div className="text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
            <Smartphone className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            CrediControl
          </h1>
          <p className="text-xs text-muted-foreground max-w-xs mx-auto">
            El control total de tus cobros, clientas e inventario desde el teléfono.
          </p>
        </div>

        {/* Configuración de tu Negocio para Recibos */}
        <Card className="border-border shadow-md">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center gap-2 pb-1 border-b border-border">
              <Store className="w-4 h-4 text-primary" />
              <h3 className="font-bold text-sm text-foreground">
                Identidad de tu Negocio (Para Recibos)
              </h3>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Nombre de tu Negocio o Showroom
              </label>
              <Input
                placeholder="Ej. Showroom & Modas Paula"
                value={negocioNombre}
                onChange={(e) => setNegocioNombre(e.target.value)}
                className="h-10"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Teléfono de Contacto (WhatsApp)
              </label>
              <Input
                placeholder="Ej. 11 2345 6789"
                value={telefonoNegocio}
                onChange={(e) => setTelefonoNegocio(e.target.value)}
                className="h-10"
              />
            </div>

            <Button
              type="button"
              onClick={async () => {
                await updateProfile({ negocio_nombre: negocioNombre, telefono: telefonoNegocio });
                setPerfilGuardado(true);
                setTimeout(() => setPerfilGuardado(false), 2500);
              }}
              className="w-full h-10 text-xs font-bold gap-1.5"
            >
              <Check className="w-4 h-4" />
              {perfilGuardado ? "✓ ¡Datos guardados correctamente!" : "Guardar Datos del Negocio"}
            </Button>
          </CardContent>
        </Card>

        {/* Si ya hay sesión activa */}
        {currentUser ? (
          <Card className="border-border shadow-md">
            <CardContent className="p-5 space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base text-foreground">
                  Sesión Iniciada
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {currentUser.email}
                </p>
              </div>

              {/* Botón sincronizar ahora */}
              <div className="space-y-2 pt-2">
                <Button
                  variant="outline"
                  onClick={handleManualSync}
                  className="w-full text-xs font-semibold gap-1.5 h-11"
                >
                  <RefreshCw className="w-4 h-4" />
                  {syncStatus || "Forzar Sincronización con Nube"}
                </Button>

                <Button
                  variant="destructive"
                  onClick={handleLogout}
                  className="w-full text-xs font-semibold gap-1.5 h-11"
                >
                  <LogOut className="w-4 h-4" />
                  Cerrar Sesión
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          /* Formulario de Login */
          <Card className="border-border shadow-md">
            <CardContent className="p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-foreground">
                  Acceso de la Dueña
                </h2>
                <p className="text-xs text-muted-foreground">
                  Ingresa tus credenciales de Supabase.
                </p>
              </div>

              {errorMessage && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-600 font-medium">
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                    Correo Electrónico
                  </label>
                  <Input
                    type="email"
                    required
                    placeholder="dueña@negocio.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-11"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                    Contraseña
                  </label>
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-11 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-11 text-sm font-bold bg-emerald-600 hover:bg-emerald-700 shadow-sm mt-2"
                >
                  {isLoading ? "Ingresando..." : "Ingresar"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRegisterOwner}
                  disabled={isLoading}
                  className="w-full h-10 text-xs font-semibold mt-1"
                >
                  Crear Cuenta de Dueña
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Badges de Seguridad y Offline */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Autenticación segura con Supabase RLS</span>
          </div>
          <div className="flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
            <Sparkles className="w-3.5 h-3.5 text-teal-600" />
            <span>Persistencia local en IndexedDB (100% offline-first)</span>
          </div>
        </div>
      </div>
    </MobileContainer>
  );
}
