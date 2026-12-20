# Variables & Data Types

**variable** คือชื่อที่ใช้เก็บข้อมูลไว้ใช้ภายหลัง สร้างได้ด้วยเครื่องหมาย `=`

```python
name = "สมชาย"
age = 15
print(name)
print(age)
```

> `=` ในการเขียนโปรแกรมแปลว่า "เก็บค่าทางขวาไว้ในชื่อทางซ้าย" ไม่ใช่ "เท่ากับ" แบบคณิตศาสตร์

## Reassigning Variables

variable เปลี่ยนค่าได้ ค่าใหม่จะแทนที่ค่าเก่า

```python
score = 10
print(score)
score = 25
print(score)
score = score + 5
print(score)
```

## Variable Naming Rules

- ใช้ตัวอักษรภาษาอังกฤษ ตัวเลข และ `_` ได้
- **ห้ามขึ้นต้นด้วยตัวเลข** เช่น `1name` ผิด
- ห้ามมีช่องว่าง ใช้ `_` แทน เช่น `first_name`
- ตัวพิมพ์เล็ก/ใหญ่ต่างกัน: `Age` กับ `age` เป็นคนละ variable
- ห้ามใช้ keyword เช่น `print`, `if`, `for`

## Basic Data Types

| ชนิด | ชื่อใน Python | ตัวอย่าง |
|---|---|---|
| integer | `int` | `10`, `-3`, `0` |
| ทศนิยม | `float` | `3.14`, `-0.5` |
| ข้อความ | `str` | `"สวัสดี"`, `'A'` |
| ค่าความจริง | `bool` | `True`, `False` |

ใช้ `type()` ดูชนิดของข้อมูลได้

```python
print(type(10))
print(type(3.14))
print(type("สวัสดี"))
print(type(True))
```

## Type Conversion

ใช้ `int()`, `float()`, `str()` แปลง data type

```python
a = "25"
b = int(a)
print(b + 5)

c = 7
print("ได้ " + str(c) + " คะแนน")
```

ถ้าไม่แปลง จะเกิด error เพราะ Python ไม่ยอมเอาข้อความมาบวกกับตัวเลข ลองดู:

```python
print("ได้ " + 7 + " คะแนน")
```

## Try It

สร้าง variable `width = 8` และ `height = 5` แล้วแสดงพื้นที่สี่เหลี่ยม (กว้าง × ยาว) ใช้เครื่องหมาย `*` แทนการคูณ

```python
width = 8
height = 5
```
