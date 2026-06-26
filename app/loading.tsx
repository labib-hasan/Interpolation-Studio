export default function Loading() {
  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1600px] animate-pulse space-y-5">
        <div className="rounded-[32px] border border-white/40 bg-[var(--panel)] p-6">
          <div className="h-4 w-40 rounded-full bg-white/50" />
          <div className="mt-5 h-14 max-w-3xl rounded-[24px] bg-white/45" />
          <div className="mt-4 h-5 max-w-2xl rounded-full bg-white/40" />
        </div>
        <div className="grid gap-5 xl:grid-cols-[1.04fr_1.48fr_0.96fr]">
          {Array.from({ length: 3 }).map((_, column) => (
            <div key={column} className="space-y-5">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="rounded-[32px] border border-white/40 bg-[var(--panel)] p-5"
                >
                  <div className="h-4 w-28 rounded-full bg-white/45" />
                  <div className="mt-4 h-36 rounded-[24px] bg-white/35" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
