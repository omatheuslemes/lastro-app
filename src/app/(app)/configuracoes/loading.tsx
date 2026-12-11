import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function ConfiguracoesLoading() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Carregando Configurações">
      {/* PageHeader */}
      <div className="space-y-1.5">
        <Skeleton className="hidden h-7 w-36 md:block" />
        <Skeleton className="h-4 w-56" />
      </div>

      {/* Seção Aparência */}
      <div className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <Card className="gap-0 p-0">
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between md:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3.5 w-52" />
            </div>
            <Skeleton className="h-8 w-44 rounded-md" />
          </div>
        </Card>
      </div>

      {/* Seção Cotações e Dados */}
      <div className="space-y-3">
        <Skeleton className="h-4 w-36" />
        <Card className="gap-0 divide-y p-0">
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between md:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3.5 w-60" />
            </div>
            <Skeleton className="h-8 w-32 rounded-md" />
          </div>
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between md:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3.5 w-56" />
            </div>
            <Skeleton className="h-8 w-36 rounded-md" />
          </div>
        </Card>
      </div>

      {/* Seção Conta */}
      <div className="space-y-3">
        <Skeleton className="h-4 w-16" />
        <Card className="gap-0 p-0">
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between md:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3.5 w-44" />
            </div>
            <Skeleton className="h-8 w-24 rounded-md" />
          </div>
        </Card>
      </div>
    </div>
  );
}
