import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function CarteiraLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando Carteira">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <Skeleton className="hidden h-7 w-28 md:block" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-9 w-full rounded-md sm:w-36" />
      </div>

      {/* 3 KPIs de resumo */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4">
        <Card className="col-span-2 gap-1.5 px-4 py-3.5 sm:col-span-1 md:px-5 md:py-4">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-3.5 w-28" />
        </Card>
        <Card className="gap-1.5 px-4 py-3.5 md:px-5 md:py-4">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-3.5 w-20" />
        </Card>
        <Card className="gap-1.5 px-4 py-3.5 md:px-5 md:py-4">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-3.5 w-20" />
        </Card>
      </div>

      {/* Filtros de classe */}
      <div className="flex items-center gap-2 overflow-hidden">
        <Skeleton className="h-8 w-20 shrink-0 rounded-md" />
        <Skeleton className="h-8 w-24 shrink-0 rounded-md" />
        <Skeleton className="h-8 w-20 shrink-0 rounded-md" />
        <Skeleton className="h-8 w-28 shrink-0 rounded-md" />
      </div>

      {/* Grupo de ativos */}
      <Card className="gap-0 overflow-hidden p-0">
        <div className="flex items-center justify-between border-b px-4 py-3.5 md:px-5">
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-5 w-12 rounded-md" />
          </div>
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="divide-y">
          <div className="flex items-center justify-between px-4 py-3.5 md:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3.5 w-36" />
            </div>
            <div className="space-y-1.5 text-right">
              <Skeleton className="ml-auto h-4 w-24" />
              <Skeleton className="ml-auto h-3.5 w-16" />
            </div>
          </div>
          <div className="flex items-center justify-between px-4 py-3.5 md:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3.5 w-40" />
            </div>
            <div className="space-y-1.5 text-right">
              <Skeleton className="ml-auto h-4 w-24" />
              <Skeleton className="ml-auto h-3.5 w-16" />
            </div>
          </div>
          <div className="flex items-center justify-between px-4 py-3.5 md:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3.5 w-32" />
            </div>
            <div className="space-y-1.5 text-right">
              <Skeleton className="ml-auto h-4 w-24" />
              <Skeleton className="ml-auto h-3.5 w-16" />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
