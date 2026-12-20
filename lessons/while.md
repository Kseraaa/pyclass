# while Loop

**loop (loop)** คือการทำคำสั่งซ้ำ `while` จะทำซ้ำไปเรื่อยๆ **ตราบใดที่ condition ยังเป็นจริง**

```python
i = 1
while i <= 5:
    print("รอบที่", i)
    i += 1
print("จบลูป")
```

ลำดับการทำงาน: ตรวจ condition → ถ้าจริงทำข้างใน → กลับไปตรวจใหม่ → ถ้าเท็จออกจาก loop

## Beware of Infinite Loops!

ถ้าลืมเปลี่ยนค่า variable condition จะจริงตลอด โปรแกรมไม่มีวันหยุด ถ้าเกิดขึ้น ให้กดปุ่ม **■ หยุด**

```python
i = 1
while i <= 5:
    print(i)
    # ลืม i += 1  → วนไม่รู้จบ! กด ■ หยุด
```

## Reading Input Until Done

```python
total = 0
n = int(input("ตัวเลข (0 = จบ): "))
while n != 0:
    total += n
    n = int(input("ตัวเลข (0 = จบ): "))
print("ผลรวม =", total)
```

## break & continue

- `break` — ออกจาก loop ทันที
- `continue` — ข้ามไปรอบถัดไป

```python
while True:
    word = input("พิมพ์คำ (พิมพ์ stop เพื่อจบ): ")
    if word == "stop":
        break
    print("คุณพิมพ์:", word)
```

```python
i = 0
while i < 10:
    i += 1
    if i % 3 == 0:
        continue
    print(i)
```

## Example: Number Guessing Game

```python
secret = 7
guess = 0
count = 0
while guess != secret:
    guess = int(input("ทายเลข 1-10: "))
    count += 1
    if guess < secret:
        print("น้อยไป")
    elif guess > secret:
        print("มากไป")
print(f"ถูกต้อง! ทาย {count} ครั้ง")
```

## Try It

แสดงเลข 10 ลงไปจนถึง 1 แล้วแสดง `ปล่อยจรวด!`

```python
n = 10
```
