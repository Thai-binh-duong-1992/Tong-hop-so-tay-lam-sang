#!/bin/bash
# Dựng và kiểm PDF cho 13 sổ. Dùng: bash chay.sh [--lai] [tên sổ...]
#   Sổ nào có PDF mới hơn index.html và mới hơn công cụ thì bỏ qua (chạy tiếp được khi bị ngắt); --lai: dựng lại hết.
cd "$(dirname "$0")"; W="${WORK:-../work}"; R=ra; mkdir -p $R; LAI=0
[ "$1" = "--lai" ] && { LAI=1; shift; }
DS=("$@"); [ ${#DS[@]} = 0 ] && DS=(DMV benh-co-tim benh-ly-than-kinh benh-tim-mach can-thiep-tim-bam-sinh data-science dot-quy hoi-suc-tim-mach nguy-co-chu-phau nguy-co-tim-mach pacing sieu-am-tim suy-tim)
for s in "${DS[@]}"; do
  k=So-tay-$s; h=$W/$k/index.html; [ $s = DMV ] && h=$W/$k/sotay/index.html; o=$R/$k.pdf
  if [ $LAI = 0 ] && [ -s $o ] && [ $o -nt $h ] && [ $o -nt web2pdf.js ] && [ $o -nt print.css ]; then echo "$k: đã có, bỏ qua"
  else node web2pdf.js "$h" $o || { echo "$k: LỖI"; continue; }; fi
  python3 -I -W ignore kiem.py "$h" $o || echo "$k: lỗi khi kiểm"
done
python3 -I kiem.py --bang $R
