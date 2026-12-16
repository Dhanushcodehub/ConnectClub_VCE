export default function AlbumLoading() {
  return (
    <div className="w-full min-h-screen pt-28 pb-24 sm:pt-36 md:pt-40 md:pb-32">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="w-32 h-11 rounded-xl bg-white/[0.05] animate-pulse mb-6" />

        <div className="rounded-3xl overflow-hidden border border-white/[0.06] bg-[#0C0C12] mb-12 grid grid-cols-1 lg:grid-cols-12 animate-pulse">
          <div className="lg:col-span-6 aspect-[16/10] lg:min-h-[340px] bg-white/[0.04]" />
          <div className="lg:col-span-6 p-8 space-y-4 flex flex-col justify-center">
            <div className="flex gap-2">
              <div className="w-24 h-6 rounded-full bg-white/[0.06]" />
              <div className="w-28 h-6 rounded-full bg-white/[0.06]" />
            </div>
            <div className="w-3/4 h-10 rounded-xl bg-white/[0.08]" />
            <div className="w-full h-4 rounded bg-white/[0.04]" />
            <div className="w-5/6 h-4 rounded bg-white/[0.04]" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div
              key={i}
              className="aspect-[4/3] rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
