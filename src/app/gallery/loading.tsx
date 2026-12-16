export default function Loading() {
  return (
    <div className="w-full min-h-screen pt-28 pb-24 sm:pt-36 md:pt-44 md:pb-32">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-12 space-y-4">
          <div className="w-36 h-4 rounded-full bg-white/[0.06] animate-pulse" />
          <div className="w-72 sm:w-96 h-12 rounded-xl bg-white/[0.08] animate-pulse" />
          <div className="w-full max-w-xl h-5 rounded-lg bg-white/[0.04] animate-pulse" />
        </div>

        <div className="flex flex-wrap gap-2.5 mb-10">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="w-24 h-10 rounded-full bg-white/[0.04] border border-white/[0.06] animate-pulse"
            />
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-7">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="rounded-2xl overflow-hidden bg-[#0C0C12] border border-white/[0.06] animate-pulse"
            >
              <div className="aspect-[16/10] bg-white/[0.04]" />
              <div className="p-6 space-y-3">
                <div className="w-28 h-3.5 rounded bg-white/[0.05]" />
                <div className="w-3/4 h-6 rounded bg-white/[0.07]" />
                <div className="w-full h-4 rounded bg-white/[0.04]" />
                <div className="w-2/3 h-4 rounded bg-white/[0.04]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
