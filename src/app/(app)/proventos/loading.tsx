import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProventosLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando Proventos">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <Skeleton className="hidden h-7 w-28 md:block" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 flex-1 rounded-md sm:w-32 sm:flex-none" />
          <Skeleton className="h-9 flex-1 rounded-md sm:w-28 sm:flex-none" />
        </div>
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
        <Card className="min-w-0 gap-2 px-4 py-4 md:px-5 md:py-5">
          <Skeleton className="h-3.5 w-24 max-w-full" />
          <Skeleton className="h-7 w-28 max-w-full" />
          <Skeleton className="h-3.5 w-24 max-w-full" />
        </Card>
        <Card className="min-w-0 gap-2 px-4 py-4 md:px-5 md:py-5">
          <Skeleton className="h-3.5 w-24 max-w-full" />
          <Skeleton className="h-7 w-28 max-w-full" />
          <Skeleton className="h-3.5 w-24 max-w-full" />
        </Card>
        <Card className="min-w-0 gap-2 px-4 py-4 md:px-5 md:py-5">
          <Skeleton className="h-3.5 w-28 max-w-full" />
          <Skeleton className="h-7 w-28 max-w-full" />
          <Skeleton className="h-3.5 w-32 max-w-full" />
        </Card>
        <Card className="min-w-0 gap-2 px-4 py-4 md:px-5 md:py-5">
          <Skeleton className="h-3.5 w-28 max-w-full" />
          <Skeleton className="h-7 w-24 max-w-full" />
          <Skeleton className="h-3.5 w-28 max-w-full" />
        </Card>
      </div>

      {/* Resumo mensal tabular (6 linhas visíveis por padrão) */}
      <Card className="gap-0 overflow-hidden p-0">
        <div className="flex items-center justify-between border-b px-4 py-3.5 md:px-5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-24" />
        </div>
        <div className="divide-y">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-5"
            >
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3.5 w-12" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </Card>

      {/* Histórico */}
      <Card className="gap-0 overflow-hidden p-0">
        <div className="flex items-center justify-between border-b px-4 py-3.5 md:px-5">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 w-20" />
        </div>
        <div className="divide-y">
          <div className="flex items-center justify-between px-4 py-3 md:px-5">
            <div className="space-y-1">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3.5 w-36" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
          <div className="flex items-center justify-between px-4 py-3 md:px-5">
            <div className="space-y-1">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3.5 w-32" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
      </Card>
    </div>
  );
}
