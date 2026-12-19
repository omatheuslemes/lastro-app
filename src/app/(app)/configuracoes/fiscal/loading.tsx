import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function FiscalLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando Resumo Fiscal">
      <div className="space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-3.5 w-64" />
      </div>

      <Skeleton className="h-12 w-full rounded-lg" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="mt-2 h-6 w-32" />
        </Card>
        <Card className="p-4">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="mt-2 h-6 w-32" />
        </Card>
        <Card className="p-4">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="mt-2 h-6 w-32" />
        </Card>
      </div>

      <Skeleton className="h-48 w-full rounded-xl" />
      <Skeleton className="h-36 w-full rounded-xl" />
    </div>
  );
}
