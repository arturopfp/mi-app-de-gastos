import { Button } from "@/components/ui/button"

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center">
      <h1 className="text-4xl font-bold mb-8">Mi App de Control de Gastos</h1>
      <Button size="lg">Empezar</Button>
    </main>
  )
}