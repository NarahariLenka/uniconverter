"use client";
import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";
import { AlertTriangle, Star } from "lucide-react";
import type { CategoryId } from "@/lib/tools/registry";
import { Skeleton } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { toggleFavourite, useFavourites } from "@/lib/store";
import { cn } from "@/lib/utils";

function ToolSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading tool">
      <Skeleton className="h-72 w-full rounded-3xl" />
    </div>
  );
}

const GROUPS: Record<CategoryId, React.ComponentType<{ slug: string }>> = {
  pdf: dynamic(() => import("@/tools/groups/pdf"), { ssr: false, loading: ToolSkeleton }),
  convert: dynamic(() => import("@/tools/groups/convert"), { ssr: false, loading: ToolSkeleton }),
  image: dynamic(() => import("@/tools/groups/image"), { ssr: false, loading: ToolSkeleton }),
  media: dynamic(() => import("@/tools/groups/media"), { ssr: false, loading: ToolSkeleton }),
  download: dynamic(() => import("@/tools/groups/download"), { ssr: false, loading: ToolSkeleton }),
};

class ToolErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-center rounded-3xl border border-danger/25 bg-danger/[0.04] px-6 py-12 text-center">
        <AlertTriangle className="size-8 text-danger" aria-hidden="true" />
        <p className="mt-3 font-semibold text-ink">This tool hit an unexpected problem</p>
        <p className="mt-1 max-w-md text-sm text-muted">{this.state.error.message || "Something went wrong while loading or running the tool."} Your files were not uploaded anywhere.</p>
        <Button className="mt-5" variant="secondary" onClick={() => this.setState({ error: null })}>
          Reload tool
        </Button>
      </div>
    );
  }
}

export function ToolRunner({ slug, category }: { slug: string; category: CategoryId }) {
  const Group = GROUPS[category];
  return (
    <ToolErrorBoundary>
      <Group slug={slug} />
    </ToolErrorBoundary>
  );
}

export function FavouriteButton({ slug, name }: { slug: string; name: string }) {
  const favs = useFavourites();
  const on = favs.includes(slug);
  return (
    <Button variant="secondary" size="sm" onClick={() => toggleFavourite(slug)} aria-pressed={on} title={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}>
      <Star className={cn("size-4", on && "fill-amber-500 text-amber-500")} aria-hidden="true" />
      {on ? "Favourited" : "Favourite"}
    </Button>
  );
}
