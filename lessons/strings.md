# Strings

ข้อความ (`str`) คือตัวอักษรเรียงต่อกัน อยู่ในเครื่องหมาย `"..."` หรือ `'...'`

## Concatenation & Repetition

```python
first = "Py"
second = "thon"
print(first + second)
print("ฮา" * 3)
```

## Length & Indexing

`len()` หาความยาว ตำแหน่งตัวอักษร (index) เริ่มนับจาก **0**

```python
word = "Python"
print(len(word))
print(word[0])
print(word[1])
print(word[-1])
```

`word[-1]` คือตัวสุดท้าย, `word[-2]` คือตัวรองสุดท้าย

## Slicing

`word[a:b]` คือตัวที่ a ถึงตัวก่อน b

```python
word = "Python"
print(word[0:2])
print(word[2:])
print(word[:4])
print(word[::-1])
```

`[::-1]` คือกลับข้อความ

## Common String Methods

```python
s = "  Hello World  "
print(s.upper())
print(s.lower())
print(s.strip())
print(s.replace("World", "Python"))
print("Hello" in s)
```

| method | ทำอะไร |
|---|---|
| `.upper()` / `.lower()` | ตัวพิมพ์ใหญ่ / เล็ก |
| `.strip()` | ตัดช่องว่างหัวท้าย |
| `.replace(a, b)` | แทนที่ a ด้วย b |
| `.split()` | แยกเป็น list |
| `.count(x)` | นับจำนวน x |

## f-strings

ใส่ `f` หน้าเครื่องหมายคำพูด แล้วใส่ variable ใน `{ }`

```python
name = "มานี"
score = 87.456
print(f"{name} ได้ {score} คะแนน")
print(f"{name} ได้ {score:.1f} คะแนน")
```

`{score:.1f}` คือแสดงทศนิยม 1 ตำแหน่ง

## Try It

รับชื่อ แล้วแสดงชื่อนั้นแบบกลับหลัง และบอกว่ามีกี่ตัวอักษร

```python
name = input("ชื่อ: ")
```
