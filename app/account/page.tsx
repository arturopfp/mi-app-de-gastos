'use client'

import { useEffect, useState, Suspense, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ThemeToggle } from '@/components/theme-toggle'

type Profile = {
  subscription_status: string | null
}

function AccountPageContent() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [verifying, setVerifying] = useState(false)
  const [isManaging, setIsManaging] = useState(false)

  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()

  const fetchProfile = useCallback(async () => {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data, error } = await supabase
        .from('profiles')
        .select('subscription_status')
        .eq('id', user.id)
        .single()

      if (error) {
        console.error('Error fetching profile:', error)
      } else {
        setProfile(data)
      }
    }
    setLoading(false)
  }, [supabase])


  useEffect(() => {
    const paymentSuccess = searchParams.get('payment_success') === 'true'

    if (paymentSuccess) {
      setVerifying(true)
      
      const interval = setInterval(async () => {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { data } = await supabase
            .from('profiles')
            .select('subscription_status')
            .eq('id', user.id)
            .single()

          if (data?.subscription_status === 'active') {
            clearInterval(interval)
            setProfile(data)
            setVerifying(false)
            router.replace('/account', { scroll: false })
          }
        }
      }, 2000)

      const timeout = setTimeout(() => {
        clearInterval(interval)
        if(verifying) {
          setVerifying(false)
          fetchProfile()
        }
      }, 15000)

      return () => {
        clearInterval(interval)
        clearTimeout(timeout)
      }
    } else {
      fetchProfile()
    }
  }, [supabase, searchParams, router, fetchProfile, verifying])

  const handleUpgrade = async () => {
    try {
      const res = await fetch('/api/stripe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!res.ok) {
        const errorBody = await res.json();
        alert(`Error del servidor: ${errorBody.error || 'Ocurrió un problema.'}`);
        return;
      }

      const { url } = await res.json();
      if (url) {
        window.location.href = url;
      }
    } catch (error) {
      alert('No se pudo conectar con el servidor de pagos.');
    }
  }
  
  const handleManageSubscription = async () => {
      setIsManaging(true)
      alert("La gestión de la suscripción se implementará a continuación.")
      setIsManaging(false)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/auth/login')
  }

  if (loading && !verifying) {
    return <div className="flex h-screen w-full items-center justify-center">Cargando...</div>
  }

  if (verifying) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center">
        <p className="text-lg font-semibold">Verificando tu suscripción...</p>
        <p className="text-sm text-muted-foreground">Esto puede tardar unos segundos.</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-muted/40">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b bg-background px-4 sm:px-8">
        <Link href="/dashboard">
          <Button variant="outline" size="icon" className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-xl sm:text-2xl font-semibold">Mi Cuenta</h1>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Button variant="outline" onClick={handleLogout}>Cerrar Sesión</Button>
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center p-4 sm:py-8">
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle>Suscripción</CardTitle>
            <CardDescription>
              Gestiona tu plan y tu información de facturación.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex justify-between items-center p-4 border rounded-lg bg-background">
                <div>
                  <h3 className="font-medium text-muted-foreground">Plan Actual</h3>
                  <p className={`font-semibold text-lg ${
                    profile?.subscription_status === 'active'
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-foreground'
                  }`}>
                    {profile?.subscription_status === 'active' ? 'Premium' : 'Gratis'}
                  </p>
                </div>
                {profile?.subscription_status === 'active' ? (
                  <Button onClick={handleManageSubscription} disabled={isManaging}>
                    {isManaging ? "Cargando..." : "Gestionar Suscripción"}
                  </Button>
                ) : (
                  <Button className="w-full sm:w-auto" onClick={handleUpgrade}>
                    Actualizar a Premium
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}

export default function AccountPage() {
  return (
    <Suspense fallback={<div className="flex h-screen w-full items-center justify-center">Cargando...</div>}>
      <AccountPageContent />
    </Suspense>
  )
}
