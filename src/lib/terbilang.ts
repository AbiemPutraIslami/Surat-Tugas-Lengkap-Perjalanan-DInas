function _terbilang(angka: number): string {
  const words = [
    "", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", 
    "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas"
  ];
  let res = "";

  if (angka < 12) res = words[angka];
  else if (angka < 20) res = _terbilang(angka - 10) + " Belas";
  else if (angka < 100) res = _terbilang(Math.floor(angka / 10)) + " Puluh " + _terbilang(angka % 10);
  else if (angka < 200) res = "Seratus " + _terbilang(angka - 100);
  else if (angka < 1000) res = _terbilang(Math.floor(angka / 100)) + " Ratus " + _terbilang(angka % 100);
  else if (angka < 2000) res = "Seribu " + _terbilang(angka - 1000);
  else if (angka < 1000000) res = _terbilang(Math.floor(angka / 1000)) + " Ribu " + _terbilang(angka % 1000);
  else if (angka < 1000000000) res = _terbilang(Math.floor(angka / 1000000)) + " Juta " + _terbilang(angka % 1000000);
  else if (angka < 1000000000000) res = _terbilang(Math.floor(angka / 1000000000)) + " Miliar " + _terbilang(angka % 1000000000);
  else res = "Angka terlalu besar";

  return res;
}

export function terbilang(angka: number): string {
  if (angka === undefined || angka === null || isNaN(angka)) return "";
  const normalized = Math.abs(Math.floor(angka));
  if (normalized === 0) return "Nol";
  return _terbilang(normalized).replace(/\s+/g, " ").trim();
}
