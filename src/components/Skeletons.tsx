'use client';

export function HistorySkeleton() {
  return (
    <div className="space-y-3.5 animate-pulse" aria-hidden="true">
      {/* Панель поиска и фильтров */}
      <div className="flex items-center gap-2">
        <div className="flex-1 h-[42px] rounded-xl bg-[#EAE8E1]" />
        <div className="w-[104px] h-[42px] rounded-xl bg-[#EAE8E1]" />
      </div>

      {/* Первая группа операций */}
      <div className="space-y-2 pt-0.5">
        <div className="h-3 w-20 rounded-md bg-[#EAE8E1] ml-1" />
        <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl divide-y divide-[#F2EFE8] overflow-hidden">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="px-3.5 py-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-[#EAE8E1] shrink-0" />
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="h-3.5 w-32 max-w-[70%] rounded-md bg-[#EAE8E1]" />
                  <div className="h-3 w-24 max-w-[50%] rounded-md bg-[#F0EEE8]" />
                </div>
              </div>
              <div className="h-4 w-16 rounded-md bg-[#EAE8E1] shrink-0" />
            </div>
          ))}
        </div>
      </div>

      {/* Вторая группа операций */}
      <div className="space-y-2">
        <div className="h-3 w-24 rounded-md bg-[#EAE8E1] ml-1" />
        <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl divide-y divide-[#F2EFE8] overflow-hidden">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="px-3.5 py-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-[#EAE8E1] shrink-0" />
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="h-3.5 w-28 max-w-[65%] rounded-md bg-[#EAE8E1]" />
                  <div className="h-3 w-20 max-w-[45%] rounded-md bg-[#F0EEE8]" />
                </div>
              </div>
              <div className="h-4 w-14 rounded-md bg-[#EAE8E1] shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ObligationsSkeleton() {
  return (
    <div className="space-y-3 animate-pulse" aria-hidden="true">
      <div className="h-[42px] w-full rounded-xl bg-[#EAE8E1]" />

      <div className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl divide-y divide-[#F2EFE8] overflow-hidden">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="px-3.5 py-3 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-[#EAE8E1] shrink-0" />
              <div className="space-y-2 flex-1 min-w-0">
                <div className="h-3.5 w-28 rounded-md bg-[#EAE8E1]" />
                <div className="h-3 w-24 rounded-md bg-[#F0EEE8]" />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="h-4 w-14 rounded-md bg-[#EAE8E1]" />
              <div className="h-8 w-20 rounded-xl bg-[#EAE8E1]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function GoalsSkeleton() {
  return (
    <div className="space-y-3.5 animate-pulse" aria-hidden="true">
      <div className="h-28 w-full rounded-3xl bg-[#EAE8E1]" />
      <div className="h-[42px] w-full rounded-xl bg-[#EAE8E1]" />
      {[0, 1].map((idx) => (
        <div
          key={idx}
          className="bg-[#FFFFFF] border border-[#E8E5DC] rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1.5 flex-1">
              <div className="h-4 w-32 rounded-md bg-[#EAE8E1]" />
              <div className="h-3 w-24 rounded-md bg-[#F0EEE8]" />
            </div>
            <div className="h-5 w-16 rounded-md bg-[#EAE8E1]" />
          </div>
          <div className="h-2 w-full rounded-full bg-[#F0EEE8]" />
          <div className="grid grid-cols-2 gap-2">
            <div className="h-9 rounded-xl bg-[#EAE8E1]" />
            <div className="h-9 rounded-xl bg-[#F0EEE8]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="space-y-3.5 animate-pulse" aria-hidden="true">
      <div className="h-14 rounded-2xl bg-[#EAE8E1]" />
      <div className="grid grid-cols-2 gap-2.5">
        <div className="h-24 rounded-3xl bg-[#EAE8E1]" />
        <div className="h-24 rounded-3xl bg-[#EAE8E1]" />
      </div>
      <div className="h-56 rounded-3xl bg-[#EAE8E1]" />
      <div className="h-44 rounded-3xl bg-[#EAE8E1]" />
    </div>
  );
}