# for Loop & range()

`for` ใช้วนทีละตัวในกลุ่มข้อมูล เช่น ตัวเลขในช่วง ตัวอักษรในข้อความ หรือสมาชิกใน list

## range()

`range()` สร้างลำดับตัวเลข

| แบบ | ได้ |
|---|---|
| `range(5)` | 0, 1, 2, 3, 4 |
| `range(1, 6)` | 1, 2, 3, 4, 5 |
| `range(0, 10, 2)` | 0, 2, 4, 6, 8 |
| `range(5, 0, -1)` | 5, 4, 3, 2, 1 |

> ตัวเลขสุดท้ายของ `range` **ไม่รวม** อยู่ในผลลัพธ์

```python
for i in range(1, 6):
    print(i)
```

```python
for i in range(0, 21, 5):
    print(i)
```

## Multiplication Table

```python
n = int(input("แม่: "))
for i in range(1, 13):
    print(f"{n} x {i} = {n * i}")
```

## Looping Through a String

```python
for ch in "Python":
    print(ch)
```

## Summing with a Loop

รูปแบบที่ใช้บ่อย: สร้าง variable เก็บผลรวมเป็น 0 ก่อน loop แล้วบวกเพิ่มใน loop

```python
total = 0
for i in range(1, 101):
    total += i
print("1 + 2 + ... + 100 =", total)
```

## Nested Loops

```python
for row in range(1, 5):
    print("*" * row)
```

```python
for i in range(1, 4):
    for j in range(1, 4):
        print(i * j, end=" ")
    print()
```

`end=" "` ทำให้ `print` ไม่ขึ้นบรรทัดใหม่ แต่ต่อด้วยช่องว่างแทน

## while vs for

- รู้จำนวนรอบแน่นอน → ใช้ `for`
- ทำไปเรื่อยๆ จนกว่า condition จะเปลี่ยน → ใช้ `while`

## Try It

รับ integer n แล้วแสดงเฉพาะเลขคู่ตั้งแต่ 2 ถึง n และผลรวมของเลขคู่เหล่านั้น

```python
n = int(input("n: "))
```
