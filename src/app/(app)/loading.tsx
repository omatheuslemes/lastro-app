import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function VisaoGeralLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando Visão Geral">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <Skeleton className="hidden h-7 w-32 md:block" />
          <Skeleton className="h-4 w-52" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 flex-1 rounded-md sm:w-28 sm:flex-none" />
          <Skeleton className="h-9 flex-1 rounded-md sm:w-24 sm:flex-none" />
        </div>
      </div>

      {/* Hero de Patrimônio */}
      <Card className="gap-3 p-5 md:p-6">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-3.5 w-24" />
        </div>
        <Skeleton className="h-9 w-52 md:h-10 md:w-64" />
        <div className="flex flex-wrap items-center gap-4 border-t pt-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-44" />
        </div>
      </Card>

      {/* 2 KPIs Secundários */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Card className="min-w-0 gap-2 px-3.5 py-3.5 sm:px-4 sm:py-4 md:px-5 md:py-5">
          <Skeleton className="h-3.5 w-24 max-w-full" />
          <Skeleton className="h-7 w-28 max-w-full" />
          <Skeleton className="h-3.5 w-24 max-w-full" />
        </Card>
        <Card className="min-w-0 gap-2 px-3.5 py-3.5 sm:px-4 sm:py-4 md:px-5 md:py-5">
          <Skeleton className="h-3.5 w-28 max-w-full" />
          <Skeleton className="h-7 w-24 max-w-full" />
          <Skeleton className="h-3.5 w-24 max-w-full" />
        </Card>
      </div>

      {/* Estratégia Ativa + Top posições */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="gap-4 p-4 md:p-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-12 w-full rounded-md" />
          </div>
        </Card>

        <Card className="gap-4 p-4 md:p-5">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3.5 w-40" />
            </div>
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-11 w-full rounded-md" />
            <Skeleton className="h-11 w-full rounded-md" />
            <Skeleton className="h-11 w-full rounded-md" />
          </div>
        </Card>
      </div>
    </div>
  );
}
