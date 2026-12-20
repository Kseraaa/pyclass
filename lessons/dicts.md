# Dictionaries

**dictionary** เก็บข้อมูลเป็นคู่ **key (key) : ค่า (value)** เหมือนพจนานุกรมที่ค้นคำแล้วได้ความหมาย เขียนในวงเล็บปีกกา `{ }`

```python
student = {"name": "มานี", "age": 15, "class": "ม.3/2"}
print(student["name"])
print(student["age"])
```

## Adding & Updating Values

```python
student = {"name": "มานี", "age": 15}
student["age"] = 16          # แก้ค่า
student["school"] = "ราชวินิต"  # เพิ่มคู่ใหม่
print(student)
del student["school"]        # ลบ
print(student)
```

## Checking for a Key

ถ้าเรียก key ที่ไม่มีจะเกิด `KeyError` ใช้ `in` หรือ `.get()` ป้องกัน

```python
price = {"ข้าวมันไก่": 50, "ก๋วยเตี๋ยว": 45}
print("ส้มตำ" in price)
print(price.get("ส้มตำ", "ไม่มีในเมนู"))
```

## Looping Through a Dictionary

```python
price = {"ข้าวมันไก่": 50, "ก๋วยเตี๋ยว": 45, "ผัดกะเพรา": 55}
for menu, p in price.items():
    print(f"{menu}: {p} บาท")
```

- `.keys()` — key ทั้งหมด
- `.values()` — ค่าทั้งหมด
- `.items()` — คู่ (key, ค่า)

## Example: Counting

ใช้ dictionary นับว่าแต่ละอย่างเกิดขึ้นกี่ครั้ง

```python
text = "banana"
count = {}
for ch in text:
    if ch in count:
        count[ch] += 1
    else:
        count[ch] = 1
print(count)
```

## Try It

สร้าง dictionary เก็บชื่อเพื่อน 3 คนกับเบอร์โทร แล้วรับชื่อจากผู้ใช้ ถ้ามีให้แสดงเบอร์ ถ้าไม่มีให้แสดง `ไม่พบชื่อนี้`

```python
phone = {}
```
