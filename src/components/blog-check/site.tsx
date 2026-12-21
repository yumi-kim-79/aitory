"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { BC_PREFIX, IS_POSTFIT, stripBc } from "@/lib/blog-check/site";

/** 코드에는 "/blog-check/…"로 적고, 포스트핏에서는 짧은 주소로 바꿔 건다. */
export function BcLink({ href, ...rest }: ComponentProps<typeof Link>) {
  return <Link href={IS_POSTFIT && typeof href === "string" ? stripBc(href) : href} {...rest} />;
}

/** 어느 사이트에서 보든 "/blog-check/…" 꼴로 돌려준다. */
export function useBcPathname(): string {
  const pathname = usePathname();
  if (!IS_POSTFIT || pathname === BC_PREFIX || pathname.startsWith(BC_PREFIX + "/")) return pathname;
  return BC_PREFIX + (pathname === "/" ? "" : pathname);
}
