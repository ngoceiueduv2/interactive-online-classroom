import { useEffect, useState } from "react";
import type { RoomLanguage } from "../classroom/roomLanguage";
import styles from "./brand.module.css";

type Brand = { name: string; privacyPath: string; termsPath: string };
let lookup: Promise<Brand | undefined> | undefined;

export function useBrand() {
  const [brand, setBrand] = useState<Brand>();
  useEffect(() => {
    let active = true;
    lookup ??= fetch("/api/v1/brand", { signal: AbortSignal.timeout(5000) })
      .then(async (response) => {
        if (response.ok) return (await response.json()) as Brand;
        lookup = undefined;
        return undefined;
      })
      .catch(() => {
        lookup = undefined;
        return undefined;
      });
    void lookup.then((profile) => {
      if (active) setBrand(profile);
    });
    return () => {
      active = false;
    };
  }, []);
  return brand;
}

export function BrandFooter({
  language,
  showBrand = true,
}: {
  language: RoomLanguage;
  showBrand?: boolean;
}) {
  const brand = useBrand();
  const vi = language === "vi";
  return (
    <footer className={styles.footer}>
      {showBrand && brand && <a href="/">{brand.name}</a>}
      <nav aria-label={vi ? "Thông tin dịch vụ" : "Service information"}>
        <a
          href={brand?.privacyPath ?? "/privacy"}
          target="_blank"
          rel="noopener noreferrer"
        >
          {vi ? "Quyền riêng tư" : "Privacy Policy"}
        </a>
        <a
          href={brand?.termsPath ?? "/terms"}
          target="_blank"
          rel="noopener noreferrer"
        >
          {vi ? "Điều khoản sử dụng" : "Terms of Service"}
        </a>
      </nav>
    </footer>
  );
}
