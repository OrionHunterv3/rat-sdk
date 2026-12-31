mov64 r0, 1
mov64 r4, 0
ldxb r2, [r1 + 1]
jeq r2, 0, +8
ldxb r3, [r1 + 7]
lsh64 r3, 2
add64 r3, 300
ldxb r5, [r1 + 4]
sub64 r3, r5
jle r3, r4, +2
mov64 r4, r3
mov64 r0, 1
ldxb r2, [r1 + 0]
jeq r2, 0, +8
ldxb r3, [r1 + 6]
lsh64 r3, 2
add64 r3, 300
ldxb r5, [r1 + 3]
sub64 r3, r5
jle r3, r4, +2
mov64 r4, r3
mov64 r0, 0
ldxb r2, [r1 + 2]
jeq r2, 0, +8
ldxb r3, [r1 + 8]
lsh64 r3, 2
add64 r3, 300
ldxb r5, [r1 + 5]
sub64 r3, r5
jle r3, r4, +2
mov64 r4, r3
mov64 r0, 2
exit
