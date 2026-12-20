# if / elif / else

`if` ใช้ตัดสินใจว่าจะทำคำสั่งหรือไม่ ขึ้นอยู่กับ condition ว่าเป็น `True` หรือ `False`

```python
age = 16
if age >= 15:
    print("ทำบัตรประชาชนได้แล้ว")
print("จบโปรแกรม")
```

> **ระวัง:** ต้องมี `:` ท้ายบรรทัด `if` และ **ย่อหน้า (เว้น 4 ช่อง)** คำสั่งที่อยู่ข้างใน — กด **Tab** เพื่อย่อหน้าได้

## if ... else

`else` คือ "ถ้าไม่ใช่"

```python
n = int(input("ตัวเลข: "))
if n % 2 == 0:
    print("คู่")
else:
    print("คี่")
```

## if ... elif ... else

`elif` (else if) ใช้ตรวจหลาย condition ต่อกัน Python จะทำ **เฉพาะ condition แรกที่เป็นจริง**

```python
score = int(input("คะแนน: "))
if score >= 80:
    print("A")
elif score >= 70:
    print("B")
elif score >= 60:
    print("C")
else:
    print("ต้องพยายามอีก")
```

## Combining Conditions with and / or

```python
temp = 30
rain = False
if temp > 25 and not rain:
    print("ไปเล่นข้างนอกได้")
else:
    print("อยู่บ้านดีกว่า")
```

## Nested if

```python
age = 20
has_ticket = True
if age >= 18:
    if has_ticket:
        print("เข้าได้")
    else:
        print("ต้องซื้อตั๋วก่อน")
else:
    print("อายุไม่ถึง")
```

## Common Mistakes

- ลืม `:` ท้าย `if` / `elif` / `else`
- ย่อหน้าไม่เท่ากัน
- ใช้ `=` แทน `==`

ลองหาว่าโค้ดนี้ผิดตรงไหน แล้วแก้ให้รันได้

```python
x = 5
if x = 5
print("ห้า")
```

## Try It

รับปี ค.ศ. แล้วบอกว่าเป็นปีอธิกสุรทิน (leap year) หรือไม่ — หารด้วย 4 ลงตัว แต่ถ้าหารด้วย 100 ลงตัวต้องหารด้วย 400 ลงตัวด้วย

```python
year = int(input("ปี ค.ศ.: "))
```
