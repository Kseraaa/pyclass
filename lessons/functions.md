# Functions

**function** คือกลุ่มคำสั่งที่ตั้งชื่อไว้ เรียกใช้ซ้ำได้หลายครั้ง เราใช้ function มาตลอด เช่น `print()`, `len()`, `input()` ตอนนี้มาสร้างเองกัน

```python
def greet():
    print("สวัสดีครับ")
    print("ยินดีต้อนรับ")

greet()
greet()
```

ใช้คำว่า `def` ตามด้วยชื่อ function วงเล็บ และ `:` แล้วย่อหน้าคำสั่งข้างใน

## Parameters

ส่งข้อมูลเข้าไปใน function ได้

```python
def greet(name):
    print(f"สวัสดี {name}!")

greet("มานะ")
greet("ปิติ")
```

```python
def rectangle(w, h):
    print("พื้นที่ =", w * h)

rectangle(4, 5)
rectangle(10, 2)
```

## return: Returning a Value

`return` ส่งผลลัพธ์กลับไปให้ผู้เรียก นำไปใช้ต่อได้ และ function จะจบทันทีที่เจอ `return`

```python
def square(x):
    return x * x

a = square(5)
print(a)
print(square(3) + square(4))
```

> `print` แค่แสดงผลบนจอ ส่วน `return` ส่งค่ากลับมาให้ใช้ต่อ — function ที่ดีมักใช้ `return`

## Default Parameter Values

```python
def power(base, exp=2):
    return base ** exp

print(power(3))
print(power(2, 10))
```

## Example: Grading Function

```python
def grade(score):
    if score >= 80:
        return "A"
    elif score >= 70:
        return "B"
    elif score >= 60:
        return "C"
    elif score >= 50:
        return "D"
    return "F"

for s in [95, 72, 50, 31]:
    print(s, grade(s))
```

## Local Variables

variable ที่สร้างใน function ใช้ได้เฉพาะใน function นั้น

```python
def f():
    secret = 42
    return secret

print(f())
print(secret)
```

บรรทัดสุดท้ายจะ error เพราะ `secret` มีอยู่แค่ใน function `f`

## Try It

เขียน function `is_prime(n)` ส่งกลับ `True` ถ้า n เป็นจำนวนเฉพาะ แล้วแสดงจำนวนเฉพาะทั้งหมดตั้งแต่ 1 ถึง 50

```python
def is_prime(n):
    pass

for i in range(1, 51):
    if is_prime(i):
        print(i, end=" ")
```

**ยินดีด้วย!** เรียนครบพื้นฐานแล้ว ไปลองทำแบบฝึกหัดเก็บคะแนนกันเลย
